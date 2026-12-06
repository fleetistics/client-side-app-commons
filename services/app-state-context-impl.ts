import { AppState, NativeEventSubscription } from 'react-native';
import { IAppStateContext, AppStateListener } from '@/client-side.Commons/services/missions/app-state-context';

// State is module-level so every instance (and the legacy function wrappers in app-state-context.tsx) shares it.
let mIsAppActive = true;
let mIsAppInited = false;
let mIsAppActiveIListeners: AppStateListener[] = [];
let mAppStateSubscription: NativeEventSubscription | null = null;
let mAppIsActiveDelayTimer: ReturnType<typeof setTimeout> | null = null;

const onAppStateChanged = (nextAppState: string) => {
    console.log(`AppStateContext::onAppStateChanged nextAppState [${nextAppState}] mIsAppActive ${mIsAppActive} mAppIsActiveDelayTimer ${mAppIsActiveDelayTimer == null}`);
    if (nextAppState === 'active') {
        if (!mIsAppActive) {
            mIsAppActive = true;
            if (mAppIsActiveDelayTimer) clearTimeout(mAppIsActiveDelayTimer);
            mAppIsActiveDelayTimer = setTimeout(() => {
                mAppIsActiveDelayTimer = null;
                if (mIsAppActive) {
                    mIsAppActiveIListeners.forEach(l => l(true));
                }
            }, 1000);
        }
    } else {
        if (mAppIsActiveDelayTimer) {
            clearTimeout(mAppIsActiveDelayTimer);
            mAppIsActiveDelayTimer = null;
        }
        if (mIsAppActive) {
            mIsAppActive = false;
            mIsAppActiveIListeners.forEach(l => l(false));
        }
    }
};

export class AppStateContextImpl implements IAppStateContext {
    // Starts listening to RN AppState; call once at startup.
    public InitAppStateListener(): void {
        mAppStateSubscription?.remove();
        mAppStateSubscription = AppState.addEventListener('change', onAppStateChanged);

        setTimeout(() => {
            console.log(`AppStateContext::InitAppStateListener - marked as Inited after timeout`);
            mIsAppInited = true;
        }, 15000);
    }
    public GetIsAppActive(): boolean {
        return mIsAppActive;
    }
    public GetIsAppInited(): boolean {
        return mIsAppInited;
    }
    public SubscribeIsAppActive(listener: AppStateListener): () => void {
        mIsAppActiveIListeners.push(listener);
        return () => {
            mIsAppActiveIListeners = mIsAppActiveIListeners.filter(l => l !== listener);
        };
    }
}
