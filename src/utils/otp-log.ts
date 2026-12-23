import { isTest } from '../config/env';

type OtpChannel = 'email' | 'phone' | 'sms';

/** Print issued OTPs/codes on the server console for local and deployed debugging. */
export function logIssuedOtp(params: {
  type: string;
  channel: OtpChannel;
  target: string;
  code: string;
}): void {
  if (isTest()) {
    return;
  }

  console.info(
    `[otp] type=${params.type} channel=${params.channel} to=${params.target} code=${params.code}`
  );
}
