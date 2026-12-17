import { useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};

// `getServerSnapshot` runs during SSR while `getSnapshot` runs on the client.
export function useClientOnlyValue<S, C>(server: S, client: C): S | C {
  return useSyncExternalStore<S | C>(
    emptySubscribe,
    () => client,
    () => server
  );
}
