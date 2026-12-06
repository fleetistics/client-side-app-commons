import { GlobalAlert } from "@/client-side.Commons/lib/global-alert";

import { isLocationPermissionError, LocationProviderStatus, LocationProviderStatusEnum, LocationService } from "./location-service";
import BackgroundGeolocation, { AuthorizationStatus } from "react-native-background-geolocation";
import type { AuthorizationEvent, HttpEvent, HeartbeatEvent, Location, LocationError, ProviderChangeEvent, Subscription } from '@transistorsoft/background-geolocation-types';
import { APP_URLS } from "@/client-side.Impl/config/app-urls";
import { AppStateContext } from "@/client-side.Commons/services/missions/app-state-context";
import type { AuthorizationConfig } from '@transistorsoft/background-geolocation-types';
import { LocationTokenContext } from '@/client-side.Commons/userSession/location-token-context';
import { USER_SESSION_CONSTS } from '@/client-side.Impl/config/userSession-consts';

const LOCATION_MESSAGES = {
    notAvailable: {
        title: 'Location Required',
        message: 'Location access is not available, but it is needed for full app functionality. Please enable location permission for this app in Settings.',
    },
    alwaysNotGranted: {
        title: 'Background Location Recommended',
        message: 'Location is only available while the app is open. For full functionality, such as team location sharing while the app is in the background, please allow location access "Always" in Settings.',
    },
};

const buildLocationAuthorization = (): AuthorizationConfig | undefined => {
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
// ---- Auth diagnostics (401 on location-report while the app reports in the background) ----
// Lines go to console AND to the plugin's persisted native log (logger.warn, because logLevel is
// Warning): the native log survives the JS runtime being dead, and can be pulled later with
// BackgroundGeolocation.logger.getLog(). Search for "[AUTH-DIAG]".
function authDiag(message: string) {
    const line = `[AUTH-DIAG] ${new Date().toISOString()} ${message}`;
    console.log(line);
    try { BackgroundGeolocation.logger.warn(line); } catch { /* logging must never break the flow */ }
}

// Describes a bearer token without exposing it: expiry time and the time left.
function describeToken(token: string | undefined | null): string {
    if (!token) return 'none';
    try {
        const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const exp = JSON.parse((globalThis as any).atob(payload)).exp as number | undefined;
        if (exp == null) return `len=${token.length} (no exp)`;
        const leftSec = Math.round(exp - Date.now() / 1000);
        return `len=${token.length} ...${token.slice(-6)} exp=${new Date(exp * 1000).toISOString()} (${leftSec >= 0 ? `in ${leftSec}s` : `EXPIRED ${-leftSec}s ago`})`;
    } catch {
        return `len=${token.length} ...${token.slice(-6)} (cannot decode)`;
    }
}

// The token the native plugin will actually send: its stored authorization.accessToken.
async function describeNativeToken(): Promise<string> {
    try {
        const state: any = await BackgroundGeolocation.getState();
        return describeToken(state?.authorization?.accessToken);
    } catch (error) {
        return `unreadable (${String(error)})`;
    }
}

export class LocationProvider {
    private static mInstance: LocationProvider | undefined;

    public static GetInstance(): LocationProvider {
        return this.mInstance ??= new LocationProvider();
    }

    private mWasAuthorized: boolean = false;
    private mHasShownInitialWarning = false;
    private mOnHttpSubscription: Subscription;
    private mOnAuthorizationSubscription: Subscription;
    private mOnLocationSubscription: Subscription;
    private mOnHeartbeatSubscription: Subscription;
    private mOnProviderChangeSubscription: Subscription;
    private mOnPowerSaveChangeSubscription: Subscription;
    private mUnsubscribeIsAppActive?: () => void;
    private mIsDestroyed = false;

    private maybeShowInitialLocationWarning(current: LocationProviderStatus) {
        if (this.mHasShownInitialWarning) return;
        this.mHasShownInitialWarning = true;
        if (current.status === LocationProviderStatusEnum.Always) return;
        const { title, message } = current.status === LocationProviderStatusEnum.AppInUse
            ? LOCATION_MESSAGES.alwaysNotGranted
            : LOCATION_MESSAGES.notAvailable;
        GlobalAlert.ShowWarning(message, title);

    }
    constructor() {
        authDiag('LocationProvider constructed');
        // BackgroundGeolocation.getProviderState()
        //     .then((event) => LocationService.GetInstance().UpdateProviderStatus(LocationProviderStatus.FromProviderChangeEvent(event)))
        //     .catch((error) => console.error('[LocationProvider] getProviderState failed', error));
BackgroundGeolocation.onEnabledChange(e => console.log('[BG] enabledChange', e));
BackgroundGeolocation.onMotionChange(e => console.log('[BG] motionChange', e.isMoving));
        // Upload results, for logging only: on a 401 the plugin refreshes its own location token
        // (see location-authorization.ts) and retries; JS doesn't need to do anything.
        this.mOnHttpSubscription = BackgroundGeolocation.onHttp(async (response: HttpEvent) => {
            console.log('[BG] http', response.status, response.responseText)
            if (response.status === 200) return;
            if (response.status === 401) {
                authDiag(`onHttp 401 - native token=${await describeNativeToken()}; plugin refreshes it`);
                return;
            }
            console.warn('[LocationProvider] onHttp error', response);
            BackgroundGeolocation.logger.error(`HTTP failed [${response.status}] [${response.responseText}]`);
        });
        // Result of the plugin's native refresh to REFRESH_LOCATION_TOKEN_URL. A failure (refresh token
        // revoked or expired) leaves uploads failing until the next check-session issues a new token.
        this.mOnAuthorizationSubscription = BackgroundGeolocation.onAuthorization((event: AuthorizationEvent) => {
            if (event.success) {
                authDiag(`location token refreshed, native token now=${describeToken(event.response?.access_token)}`);
            } else {
                authDiag(`location token refresh FAILED status=${event.status} error=${event.error}`);
            }
        });
        this.mOnLocationSubscription = BackgroundGeolocation.onLocation((location: Location) => {
            LocationService.GetInstance().CheckAndUpdateLocation(location);
        }, (error: LocationError) => {
            console.error('[LocationProvider] onLocation error', error);
        });
        this.mOnHeartbeatSubscription = BackgroundGeolocation.onHeartbeat((event: HeartbeatEvent) => {
            BackgroundGeolocation.insertLocation({ ...event.location, event: 'Heartbeat' });
        });
        this.mOnProviderChangeSubscription = BackgroundGeolocation.onProviderChange((event: ProviderChangeEvent) => {
            const isAuthorized = event.enabled && this.isAuthorizedStatus(event.status);
            if ( LocationService.GetInstance().IsLocationReported() && !isAuthorized && this.mWasAuthorized) {
                GlobalAlert.ShowWarning(
                    'Location access is off, so team location sharing will not work until it is re-enabled in Settings.',
                    'Location disabled'
                );
            }
            this.mWasAuthorized = isAuthorized;
            //LocationService.GetInstance().UpdateProviderStatus(LocationProviderStatus.FromProviderChangeEvent(event));
        });
        // OS battery saver (Android Power Saving / iOS Low Power Mode) can throttle or stop location updates.
        this.mOnPowerSaveChangeSubscription = BackgroundGeolocation.onPowerSaveChange((isPowerSaveMode: boolean) => {
            authDiag(`power save mode changed: ${isPowerSaveMode ? 'ON' : 'OFF'}`);
        });
    }
    async Init(shouldReportLocation: boolean) {
        console.log(`LocationProvider::Init called with shouldReportLocation: ${shouldReportLocation}`);
        // Issued by check-session on this app start. ready() applies the config every launch, so the
        // plugin starts from this token; afterwards it rotates it natively (also while the app is closed).
        const authorization = buildLocationAuthorization();
        authDiag(`LocationProvider.Init shouldReport=${shouldReportLocation} locationToken=${describeToken(authorization?.accessToken)}`);
        if (!authorization) {
            console.error('[LocationProvider] check-session returned no AppLocationTokenInfo; location uploads will be rejected (401)');
        }
        try {
            const state = await BackgroundGeolocation.ready({
                // Geolocation Config
                geolocation: {
                    activityType: BackgroundGeolocation.ActivityType.OtherNavigation,
                    desiredAccuracy: BackgroundGeolocation.DesiredAccuracy.High,
                    distanceFilter: 25,
                    stationaryRadius: 25,
                    stopTimeout: 30,
                    locationAuthorizationRequest: 'Always',
                    disableLocationAuthorizationAlert: true
                },
                // Logger Config
                logger: {
                    debug: false,
                    logLevel: BackgroundGeolocation.LogLevel.Warning,
                },
                // Application config
                app: {
                    heartbeatInterval: 7200,
                    notification: {
                        priority: 1,
                    },
                    enableHeadless: true,
                    stopOnTerminate: false,   // <-- Allow the background-service to continue tracking when user closes the app.
                    startOnBoot: true,        // <-- Auto start tracking when device is powered-up.
                    backgroundPermissionRationale: {
                        title: 'Allow {applicationName} to access location in the background?',
                        message: 'Background location tracking is used for team member location sharing.',
                        positiveAction: 'Change to Always',
                        negativeAction: 'Cancel',
                    },
                },
                // Http Config
                http: {
                    autoSync: true,
                    autoSyncThreshold: 0,
                    batchSync: true,          // <-- Sync locations to server in a single HTTP request.
                    maxBatchSize: 20,         // <-- Cap per request; smaller queues are still sent immediately.
                    rootProperty: '.',
                    url: APP_URLS.LOCATION_REPORT_URL,
                    // No Authorization header here: the plugin adds `Bearer <authorization.accessToken>` itself.
                },
                authorization,
                activity: {
                    disableMotionActivityUpdates: false,
                    stopOnStationary: false,
                    disableStopDetection: false,
                    motionTriggerDelay: 30000,
                },
            });
            console.log(`LocationProvider::Init completed with shouldReportLocation: ${shouldReportLocation} enabled=${state.enabled}`);
            authDiag(`ready done enabled=${state.enabled} native token=${await describeNativeToken()}`);
            try {
                authDiag(`initial power save mode: ${(await BackgroundGeolocation.isPowerSaveMode()) ? 'ON' : 'OFF'}`);
            } catch (error) {
                authDiag(`initial power save mode: unreadable (${String(error)})`);
            }
            if (shouldReportLocation) {
                if (!state.enabled) await BackgroundGeolocation.start();
                if (await this.checkProviderAfterStart() ) LocationService.GetInstance().GetCurrentLocationAsync();
            } else {
                console.log(`LocationProvider::Init stopping location report as shouldReportLocation is false`);
                await BackgroundGeolocation.stop();
            }
            const afterState = await BackgroundGeolocation.getState();
            console.log(`LocationProvider::Init afterState enabled=${state.enabled} after enabled=${afterState.enabled}`);
        } catch (error: any) {
            this.handleStartError(error, 'BackgroundGeolocation.ready failed');
        }
        // Destroy() may have run while ready() was pending; don't leave a listener nobody can remove.
        if (this.mIsDestroyed) return;
        this.mUnsubscribeIsAppActive = AppStateContext.SubscribeIsAppActive((isActive) => {
            if (!isActive) return;
            LocationService.GetInstance().GetCurrentLocationAsync();
        });
    }
    public async StopReportLocation(): Promise<void> {
        try {
            const state = await BackgroundGeolocation.getState();
            if (!state.enabled) return;
            await BackgroundGeolocation.stop();
        } catch (error: any) {
            if (!isLocationPermissionError(error)) {
                console.error('[LocationProvider] Stop failed', error);
                GlobalAlert.ShowError(error?.message ?? String(error), 'Stop location report failed');
            }
            return;
        }
        await this.flushCollectedLocations();
    }
    // Uploads whatever is still queued in the plugin's database. Best effort: a failure here
    // (offline, 401) must not affect the stop; the plugin keeps the records and retries on autoSync.
    private async flushCollectedLocations(): Promise<void> {
        try {
            const pending = await BackgroundGeolocation.getCount();
            if (pending === 0) return;
            await BackgroundGeolocation.sync();
            authDiag(`flushed ${pending} collected location(s) after stop`);
        } catch (error: any) {
            authDiag(`flush after stop failed: ${String(error?.message ?? error)}`);
        }
    }
    public async StartReportLocation(): Promise<void> {
        try {
            const state = await BackgroundGeolocation.getState();
            if (state.enabled) return;

            await BackgroundGeolocation.start();
            if ( await this.checkProviderAfterStart()) {
                LocationService.GetInstance().GetCurrentLocationAsync();
            }
        } catch (error: any) {
            this.handleStartError(error, 'Start failed');
        }
    }

    // Applies a freshly built authorization (e.g. after a new location token was issued) and, when
    // doStart is true, also starts location reporting. ready() must have run already (Init),
    // since setConfig() needs a configured plugin.
    public async UpdateAuthorization(doStart: boolean): Promise<void> {
        const authorization = buildLocationAuthorization();
        authDiag(`LocationProvider.UpdateAuthorization doStart=${doStart} locationToken=${describeToken(authorization?.accessToken)}`);
        if (!authorization) {
            console.error('[LocationProvider] no AppLocationTokenInfo available; location uploads will be rejected (401)');
            //return false;
        }
        try {
            await BackgroundGeolocation.setConfig({ authorization });
            authDiag(`authorization updated, native token=${await describeNativeToken()}`);
            if (!doStart) return;
            const state = await BackgroundGeolocation.getState();
            if (!state.enabled) await BackgroundGeolocation.start();
            if (await this.checkProviderAfterStart()) {
                LocationService.GetInstance().GetCurrentLocationAsync();
            }
        } catch (error: any) {
            this.handleStartError(error, 'UpdateAuthorization failed');
            //return false;
        }
    }
    // Reads the settled provider state after start(), syncs mWasAuthorized and shows the one-time
    // permission warning. Returns true when location is actually permitted (Always / WhenInUse).
    private async checkProviderAfterStart(): Promise<boolean> {
        // By now the OS permission prompt (if any) has been asked and answered, so this read
        // reflects the real, settled outcome.
        const providerEvent = await BackgroundGeolocation.getProviderState();
        const providerStatus = LocationProviderStatus.FromProviderChangeEvent(providerEvent);
        const isAuthorized = providerEvent.enabled && this.isAuthorizedStatus(providerEvent.status);
        this.mWasAuthorized = isAuthorized;
        this.maybeShowInitialLocationWarning(providerStatus);
        return isAuthorized;
    }
    // A permission error means location is denied (warn once); anything else is a real failure.
    private handleStartError(error: any, logContext: string) {
        if (isLocationPermissionError(error)) {
            this.maybeShowInitialLocationWarning(LocationProviderStatus.Denied());
            return;
        }
        console.error(`[LocationProvider] ${logContext}`, error);
        GlobalAlert.ShowError(error?.message ?? String(error), 'Start location report failed');
    }
    public Destroy() {
        authDiag('LocationProvider.Destroy - onHttp listener removed (native uploads continue without JS 401 handling)');
        LocationProvider.mInstance = undefined;
        this.mIsDestroyed = true;
        this.mUnsubscribeIsAppActive?.();
        this.mUnsubscribeIsAppActive = undefined;
        this.mOnHttpSubscription.remove();
        this.mOnAuthorizationSubscription.remove();
        this.mOnLocationSubscription.remove();
        this.mOnHeartbeatSubscription.remove();
        this.mOnProviderChangeSubscription.remove();
        this.mOnPowerSaveChangeSubscription.remove();
    }
    private isAuthorizedStatus(status: number): boolean {
        return status === AuthorizationStatus.Always || status === AuthorizationStatus.WhenInUse;
    }
}