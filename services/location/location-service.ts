import BackgroundGeolocation from 'react-native-background-geolocation';
import type { Location, ProviderChangeEvent } from '@transistorsoft/background-geolocation-types';
import { AccuracyAuthorization, AuthorizationStatus } from '@transistorsoft/background-geolocation-types';
import { store } from '@/client-side.Commons/dataLayer/core/store';
import { locationAcquired } from '@/app.Commons/dataLayer/api/other/locationApi';
import { GPSLocation, GPSLocationAccuracy } from '@/client-side.Commons/dataLayer/model/gps-location';
import { MathUtils } from '@/client-side.Commons/helpers/math-utils';
import { LocationProvider } from './location-provider';

export function isLocationPermissionError(error: any): boolean {
    if (!error) return false;
    const msg = typeof error === 'string' ? error : (error.message ?? '');
    return (
        msg === 'Permission denied' ||
        error?.code === 'get_current_position_error' ||
        error?.domain === 'kCLErrorDomain'
    );
}

export enum LocationProviderStatusEnum {
    PermissonDenied = -1,
    inFlightMode = 0,
    AppInUse = 1,
    Always = 2,
}

export enum LocationProviderPrecision {
    NotAvailable = 0,
    Reduced = 1,
    Cell = 2,
    Gps = 3,
}

const LOCATION_PROVIDER_STATUS_DESCRIPTIONS: Record<LocationProviderStatusEnum, string> = {
    [LocationProviderStatusEnum.PermissonDenied]: 'Location permission has been denied.',
    [LocationProviderStatusEnum.inFlightMode]: 'Location services are turned off (e.g. flight/airplane mode).',
    [LocationProviderStatusEnum.AppInUse]: 'Location is available only while the app is in use.',
    [LocationProviderStatusEnum.Always]: 'Location is available at all times, including in the background.',
};

export class LocationProviderStatus {
    public readonly status: LocationProviderStatusEnum;
    public readonly description: string;
    public readonly precision: LocationProviderPrecision;

    constructor(status: LocationProviderStatusEnum, precision: LocationProviderPrecision) {
        this.status = status;
        this.description = LOCATION_PROVIDER_STATUS_DESCRIPTIONS[status];
        this.precision = precision;
    }

    public equals(other: LocationProviderStatus | undefined): boolean {
        return !!other && this.status === other.status && this.precision === other.precision;
    }

    public static Denied(): LocationProviderStatus {
        return new LocationProviderStatus(LocationProviderStatusEnum.PermissonDenied, LocationProviderPrecision.NotAvailable);
    }

    public static FromProviderChangeEvent(event: ProviderChangeEvent): LocationProviderStatus {
        const status = !event.enabled
            ? LocationProviderStatusEnum.inFlightMode
            : event.status === AuthorizationStatus.Always
                ? LocationProviderStatusEnum.Always
                : event.status === AuthorizationStatus.WhenInUse
                    ? LocationProviderStatusEnum.AppInUse
                    : LocationProviderStatusEnum.PermissonDenied;

        const isAuthorized = status === LocationProviderStatusEnum.Always || status === LocationProviderStatusEnum.AppInUse;
        const precision = !isAuthorized
            ? LocationProviderPrecision.NotAvailable
            : event.accuracyAuthorization === AccuracyAuthorization.Reduced
                ? LocationProviderPrecision.Reduced
                : event.gps
                    ? LocationProviderPrecision.Gps
                    : event.network
                        ? LocationProviderPrecision.Cell
                        : LocationProviderPrecision.NotAvailable;

        return new LocationProviderStatus(status, precision);
    }
}

export class LocationService {
    public static GetInstance(): LocationService {
        if (!this._instance) {
            this._instance = new LocationService();
        }
        return this._instance;
    }
    protected locationToGPSLocation(position: Location, timeStamp?: number): GPSLocation {
        let acc = GPSLocationAccuracy.Bad;
        if (position.coords.accuracy < 5) acc = GPSLocationAccuracy.Fine;
        else if (position.coords.accuracy < 20) acc = GPSLocationAccuracy.Fair;
        else if (position.coords.accuracy < 50) acc = GPSLocationAccuracy.Poor;
        return {
            Odo: position.odometer,
            Lat: MathUtils.RoundTo(position.coords.latitude, 5),
            Lng: MathUtils.RoundTo(position.coords.longitude, 5),
            Alt: position.coords.altitude ?? 0,
            Acc: acc,
            Speed: position.coords.speed,
            TimeStamp: timeStamp ?? Math.floor(new Date(position.timestamp).getTime() / 1000)
        };
    }
    /**
     * The latest location without waiting when reporting is on (the plugin keeps mLatestLocation
     * fresh); when reporting is off the plugin is stopped, so ask the phone for a fix and wait.
     */
    public async GetSmartLatestGPSLocation(): Promise<GPSLocation> {
        if (this.mIsLocationReported) return this.mLatestLocation;
        return await this.GetCurrentLocationAsync();
    }

    public async GetCurrentLocationAsync(): Promise<GPSLocation> {
        console.log(`[LOC] GetCurrentLocationAsync called (isReported=${this.mIsLocationReported})`);
        try {
            var location = await BackgroundGeolocation.getCurrentPosition({
                timeout: 30,          // 30 second timeout to fetch location
                maximumAge: 5000,     // Accept the last-known-location if not older than 5000 ms.
                desiredAccuracy: 20,  // Try to fetch a location with an accuracy of 20 meters.
                samples: 3,           // How many location samples to attempt.
                persist: this.mIsLocationReported, // Not reporting: don't queue the fix, or it would be uploaded later.
            });
            console.log(`[LOC] getCurrentPosition resolved`);
            if (this.CheckAndUpdateLocation(location)) return this.mLatestLocation;
            else return this.locationToGPSLocation(location);

        } catch (error) {
            console.warn(`[LOC] getCurrentPosition failed (have last=${this.mLatestLocation.TimeStamp !== -1})`, error);
            if (this.mLatestLocation) {
                console.warn('[LocationService] getCurrentPosition failed, falling back to last known location', error);
                return this.mLatestLocation;
            }
            throw error;
        }
    }

    public CheckAndUpdateLocation(loc: Location): boolean {
        //console.log(`LocationService::CheckAndUpdateLocation ${loc.timestamp}`,loc,this.mLatestLocation);
        // Intermediate getCurrentPosition / motionchange samples: not persisted by the plugin, and a
        // rough early sample must not block the final (best) fix. The final fix arrives separately.
        const { accuracy, latitude, longitude } = loc.coords;
        const desc = `lat=${latitude} lng=${longitude} acc=${accuracy} ts=${loc.timestamp} event=${loc.event ?? '-'} sample=${!!loc.sample}`;
        if (loc.sample) {
            console.log(`[LOC] rejected (sample) ${desc}`);
            return false;
        }
        this.mLatestPlatformLocation = loc;

        if (accuracy && accuracy >= 60) {
            console.log(`[LOC] rejected (accuracy >= 60) ${desc}`);
            return false;
        }
        if (latitude == null || longitude == null) {
            console.log(`[LOC] rejected (no coords) ${desc}`);
            return false;
        }

        const ts = Math.floor(new Date(loc.timestamp).getTime() / 1000);
        const prev = this.mLatestLocation;
        const isFirst = prev.TimeStamp === -1;
        const dt = ts - (prev.TimeStamp ?? 0);
        const next = this.locationToGPSLocation(loc, ts);
        const moved = Math.abs(prev.Lat! - latitude) > 0.00001 || Math.abs(prev.Lng! - longitude) > 0.00001;
        // GPSLocationAccuracy: lower value = better (Fine = 1 ... Bad = 4).
        const betterAcc = prev.Acc == null || next.Acc! < prev.Acc;
        // Refresh timestamp/speed/accuracy periodically even when stationary.
        const staleRefresh = dt > 60;

        if (isFirst || (dt > 2 && (moved || betterAcc || staleRefresh))) {
            this.mLatestLocation = next;
            store.dispatch(locationAcquired(next));
            console.log(`[LOC] ACCEPTED -> store (first=${isFirst} dt=${dt} moved=${moved} betterAcc=${betterAcc} stale=${staleRefresh}) ${desc}`);
            return true;
        }
        console.log(`[LOC] rejected (no change: dt=${dt} moved=${moved} betterAcc=${betterAcc}) ${desc}`);
        return false;
    }

    public GetLatestGPSLocation(): GPSLocation {
        return this.mLatestLocation;
    }
    public GetLatestPlatformLocation(): Location | undefined {
        return this.mLatestPlatformLocation;
    }

    public GetIsLocationReported(): boolean {
        return this.mIsLocationReported;
    }

    // public GetProviderStatus(): LocationProviderStatus {
    //     return this.mProviderStatus;
    // }

    // public UpdateProviderStatus(next: LocationProviderStatus): void {
    //     if (this.mProviderStatus.equals(next)) return;
    //     this.mProviderStatus = next;
    //     store.dispatch(providerStatusUpdated({ status: next.status, description: next.description, precision: next.precision }));
    // }

    public InitLocationReportState(isLocationReported: boolean): void {
        console.log(`LocationService::InitLocationReportState called with isLocationReported: ${isLocationReported}`);
        this.mIsLocationReported = isLocationReported;
    }
    public IsLocationReported(): boolean {
        return this.mIsLocationReported;
    }

    public async StopLocationReport(): Promise<void> {
        if (this.mIsLocationReported) {
            await LocationProvider.GetInstance().StopReportLocation();
            this.mIsLocationReported = false;
        }
    }
    public async UpdateLocationReportState(shouldReportLocation: boolean, doRestartAuth: boolean): Promise<void> {
        console.log(`UpdateLocationReportState called with shouldReportLocation: ${shouldReportLocation}, doRestartAuth: ${doRestartAuth}, current mIsLocationReported: ${this.mIsLocationReported}`);
        if (doRestartAuth) {
            if (this.mIsLocationReported) {
                await LocationProvider.GetInstance().StopReportLocation();
            }
            this.mIsLocationReported = shouldReportLocation;
            await LocationProvider.GetInstance().UpdateAuthorization(this.mIsLocationReported);
        }
        else {
            if (shouldReportLocation == this.mIsLocationReported) return;
            this.mIsLocationReported = shouldReportLocation;
            if (this.mIsLocationReported) await LocationProvider.GetInstance().StartReportLocation();
            else await LocationProvider.GetInstance().StopReportLocation();
        }
    }

    protected mLatestPlatformLocation?: Location;
    protected mLatestLocation: GPSLocation = { TimeStamp: -1 };
    //protected mProviderStatus: LocationProviderStatus = LocationProviderStatus.Denied();

    protected mIsLocationReported: boolean = false;

    private static _instance?: LocationService;
}
