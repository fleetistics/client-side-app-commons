import type { AuthorizationConfig } from '@transistorsoft/background-geolocation-types';
import { LocationTokenContext } from '@/client-side.Commons/userSession/location-token-context';
import { USER_SESSION_CONSTS } from '@/client-side.Impl/config/userSession-consts';

/**
 * The plugin's own credential for location-report uploads, issued by check-session
 * (CheckSessionResponseData.AppLocationTokenInfo).
 *
 * The plugin sends `Authorization: Bearer <accessToken>` on every upload and, on a 401, refreshes
 * natively: it FORM-POSTs `refresh_token=<refreshToken>` to REFRESH_LOCATION_TOKEN_URL and stores the
 * access_token / refresh_token from the response. No JS is involved, so this keeps working while the
 * app is backgrounded, closed or after a reboot. It is independent of the app session's AuthToken.
 *
 * Returns undefined when check-session did not provide a token.
 */
export const buildLocationAuthorization = (): AuthorizationConfig | undefined => {
    const token = LocationTokenContext.GetFirstAppLocationToken();
    if (!token?.access_token || !token.refresh_token) return undefined;
    return {
        strategy: 'JWT',
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        refreshUrl: USER_SESSION_CONSTS.REFRESH_LOCATION_TOKEN_URL,
        refreshPayload: { refresh_token: '{refreshToken}' },
        // The refresh endpoint authenticates by the refresh token alone; don't send the expired bearer.
        refreshHeaders: {},
        // -1: refresh when an upload gets a 401 (the docs don't define whether `expires` is a duration or a timestamp).
        expires: token.expires_in,
    };
};
