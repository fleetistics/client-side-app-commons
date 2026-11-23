import { GlobalAlert } from "@/client-side.Commons/lib/global-alert";
import { LOCATION_MESSAGES } from "./location-messages";
import { isLocationPermissionError, LocationProviderStatus, LocationProviderStatusEnum, LocationService } from "./locationService";
import BackgroundGeolocation, { AuthorizationStatus } from "react-native-background-geolocation";
import type { AuthorizationEvent, HttpEvent, HeartbeatEvent, Location, LocationError, ProviderChangeEvent, Subscription } from '@transistorsoft/background-geolocation-types';
import { APP_URLS } from "@/client-side.Impl/config/app-urls";
import { SubscribeIsAppActive } from "../app-state-context";
import { buildLocationAuthorization } from "./location-authorization";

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
    private mWasAuthorized: boolean = true;
    private mHasShownInitialWarning = false;
    private mOnHttpSubscription: Subscription;
    private mOnAuthorizationSubscription: Subscription;
    private mOnLocationSubscription: Subscription;
    private mOnHeartbeatSubscription: Subscription;
    private mOnProviderChangeSubscription: Subscription;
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

        // Upload results, for logging only: on a 401 the plugin refreshes its own location token
        // (see location-authorization.ts) and retries; JS doesn't need to do anything.
        this.mOnHttpSubscription = BackgroundGeolocation.onHttp(async (response: HttpEvent) => {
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
    }
    async Init(shouldReportLocation: boolean) {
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
                    desiredAccuracy: BackgroundGeolocation.DesiredAccuracy.Medium,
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

            authDiag(`ready done enabled=${state.enabled} native token=${await describeNativeToken()}`);
            if (shouldReportLocation) {
                if (!state.enabled) await BackgroundGeolocation.start();
                // By now the OS permission prompt (if any) has been asked and answered, so this
                // read reflects the real, settled outcome — unlike the early getProviderState()
                // call above, which can still catch a NotDetermined state mid-prompt.
                const providerEvent = await BackgroundGeolocation.getProviderState();
                const providerStatus = LocationProviderStatus.FromProviderChangeEvent(providerEvent);
                //LocationService.GetInstance().UpdateProviderStatus(providerStatus);
                this.maybeShowInitialLocationWarning(providerStatus);
                
                LocationService.GetInstance().GetCurrentLocationAsync();
            } else if (state.enabled) {
                await BackgroundGeolocation.stop();
            }
        } catch (error: any) {
            if (!isLocationPermissionError(error)) {
                console.error('[LocationProvider] BackgroundGeolocation.ready failed', error);
                GlobalAlert.ShowError(error?.message ?? String(error), 'Start location report failed');
            } else {
                const deniedStatus = LocationProviderStatus.Denied();
                //LocationService.GetInstance().UpdateProviderStatus(deniedStatus);
                this.maybeShowInitialLocationWarning(deniedStatus);
            }
        }
        // Destroy() may have run while ready() was pending; don't leave a listener nobody can remove.
        if (this.mIsDestroyed) return;
        this.mUnsubscribeIsAppActive = SubscribeIsAppActive((isActive) => {
            if (!isActive) return;
            LocationService.GetInstance().GetCurrentLocationAsync();
        });
    }
    public Destroy() {
        authDiag('LocationProvider.Destroy - onHttp listener removed (native uploads continue without JS 401 handling)');
        this.mIsDestroyed = true;
        this.mUnsubscribeIsAppActive?.();
        this.mUnsubscribeIsAppActive = undefined;
        this.mOnHttpSubscription.remove();
        this.mOnAuthorizationSubscription.remove();
        this.mOnLocationSubscription.remove();
        this.mOnHeartbeatSubscription.remove();
        this.mOnProviderChangeSubscription.remove();
    }
    private isAuthorizedStatus(status: number): boolean {
        return status === AuthorizationStatus.Always || status === AuthorizationStatus.WhenInUse;
    }
}