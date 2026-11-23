import { useEffect, useState } from 'react';
import { LocationProvider } from '@/app.Commons/services/location/location-provider';
import { LocationService } from '@/app.Commons/services/location/locationService';
import { InitWaiter } from '../../client-side.Impl/bootstrap/init-waiter';

import { getErrorMessage } from '@/client-side.Commons/dataLayer/core/apiError';
import { InitError } from '@/client-side.Impl/bootstrap/init-error';
import { LocationReportEnabledManager } from '@/client-side.Impl/services/location-report-enabler';

// App-specific wrapper around the reusable LocationProvider base: LocationProvider only does
// the BackgroundGeolocation wiring and never blocks rendering, so this is where an app decides
// what "ready" means for its own startup flow and what to show while waiting for it.
export function LocationInitializer(props: { children: React.ReactNode }) {
    const [isLocationInitialized, setIsLocationInitialized] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    // Bumped by retry to re-run the effect below.
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        let locationProviderInstance: LocationProvider | undefined;
        (async () => {
            try {
                const shouldReport = await LocationReportEnabledManager.GetInstance().Init();
                if (cancelled) return;
                LocationService.GetInstance().InitLocationReportState(shouldReport);
                locationProviderInstance = new LocationProvider();
                await locationProviderInstance.Init(shouldReport);
                if (cancelled) return;
                setIsLocationInitialized(true);
            } catch (error) {
                if (cancelled) return;
                console.error('[LocationInitializer] init failed', error);
                setErrorMsg(getErrorMessage(error));
            }
        })();
        return () => {
            cancelled = true;
            locationProviderInstance?.Destroy();
        };
    }, [attempt]);

    const retry = () => {
        setErrorMsg(null);
        setAttempt((a) => a + 1);
    };

    return (
        <>
            {errorMsg ? (
                <InitError errorMsg={errorMsg} retryFunc={retry} />
            ) : !isLocationInitialized ? (
                <InitWaiter loadingLabel="Starting location report..." />
            ) : (
                props.children
            )}
        </>
    );
}
