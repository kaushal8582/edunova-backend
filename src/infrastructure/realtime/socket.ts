import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { getCorsOrigins } from '../../config/env';
import { getPermissionsForRole, type Permission } from '../../constants/permissions';
import { UserStatus, type UserRole } from '../../modules/shared/constants';
import { User } from '../../modules/users/models/user.model';
import { verifyAccessToken } from '../../utils/token';
import { registerQuizSocketHandlers } from '../../modules/quiz/realtime/quiz.socket';

export interface SocketAuthUser {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  sessionId?: string;
  permissions: readonly Permission[];
}

export interface AuthenticatedSocket extends Socket {
  data: {
    user: SocketAuthUser;
    joinedAttempts?: Set<string>;
  };
}

let ioInstance: SocketIOServer | null = null;

function extractSocketToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.replace(/^Bearer\s+/i, '').trim();
  }
  const header = socket.handshake.headers?.authorization;
  if (typeof header === 'string' && header.trim()) {
    const [scheme, token] = header.split(/\s+/);
    if (scheme?.toLowerCase() === 'bearer' && token) return token;
  }
  return null;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  if (ioInstance) return ioInstance;

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: getCorsOrigins(),
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const payload = verifyAccessToken(token);
      const user = await User.findById(payload.sub).lean();
      if (!user) {
        return next(new Error('Authentication required'));
      }
      if (
        user.status === UserStatus.SUSPENDED ||
        user.status === UserStatus.DELETED ||
        user.status === UserStatus.PENDING_VERIFICATION
      ) {
        return next(new Error('Account is not allowed to connect'));
      }
      if (user.passwordChangedAt && payload.iat) {
        const changedAtSec = Math.floor(user.passwordChangedAt.getTime() / 1000);
        if (payload.iat < changedAtSec) {
          return next(new Error('Session expired'));
        }
      }

      socket.data.user = {
        id: user._id.toString(),
        email: user.email,
        role: user.role,
        status: user.status,
        emailVerified: user.emailVerified,
        sessionId: payload.sid,
        permissions: getPermissionsForRole(user.role),
      };
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    registerQuizSocketHandlers(io, socket as AuthenticatedSocket);
  });

  ioInstance = io;
  return io;
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export async function closeSocketServer(): Promise<void> {
  if (!ioInstance) return;
  const current = ioInstance;
  ioInstance = null;
  await new Promise<void>((resolve) => {
    current.close(() => resolve());
  });
}

export function quizAttemptRoom(attemptId: string): string {
  return `quiz:attempt:${attemptId}`;
}

export function quizSetRoom(quizSetId: string): string {
  return `quiz:set:${quizSetId}`;
}

export function emitToQuizAttempt(attemptId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(quizAttemptRoom(attemptId)).emit(event, payload);
}

export function emitToQuizSet(quizSetId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(quizSetRoom(quizSetId)).emit(event, payload);
}
