/** Request DTO for sending an OTP code to a mobile number. */
export interface SendOtpDto {
  readonly phoneNumber: string;
}

/** Response DTO returned after requesting an OTP code. */
export interface SendOtpResponseDto {
  readonly message: string;
  readonly otpCode?: string;
}

/** Request DTO for verifying an OTP code. */
export interface VerifyOtpDto {
  readonly phoneNumber: string;
  readonly code: string;
  readonly otpCode?: string;
  readonly deviceId?: string;
  readonly deviceInfo?: string;
  readonly deviceName?: string;
  readonly platform?: string;
  readonly publicKey?: string;
  readonly keyAlgorithm?: string;
}

/** Strongly typed authenticated user information returned by /api/auth/me. */
export interface CurrentUserDto {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly phoneNumber: string;
  readonly roles: string[];
  readonly organizationId: string | null;
  readonly organizationName?: string | null;
  readonly profileImageUrl?: string | null;
}

/** User information returned upon successful authentication. */
export interface AuthUserDto {
  readonly id?: string;
  readonly mobileNumber?: string;
  readonly fullName?: string;
  readonly roles?: string[];
  readonly permissions?: string[];
}

/** Response DTO returned after verifying an OTP code. */
export interface VerifyOtpResponseDto {
  readonly success?: boolean;
  readonly message?: string;
  readonly token?: string;
  readonly accessToken?: string;
  readonly refreshToken?: string;
  readonly expiresAt?: string;
  readonly refreshTokenExpiresAt?: string;
  readonly user?: AuthUserDto;
}

/** Response DTO returned by the refresh-token endpoint. */
export interface RefreshTokenResponseDto {
  readonly accessToken?: string;
  readonly token?: string;
  readonly refreshToken?: string;
  readonly accessTokenExpiration?: string;
  readonly refreshTokenExpiration?: string;
  readonly expiresIn?: number;
}

/** Legacy aliases for backward compatibility if needed across features. */
export type SendOtpRequest = SendOtpDto;
export type SendOtpResponse = SendOtpResponseDto;
export type VerifyOtpRequest = VerifyOtpDto;
export type VerifyOtpResponse = VerifyOtpResponseDto;