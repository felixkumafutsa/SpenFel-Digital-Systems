import { useEffect, useState } from 'react';
import { db } from '../../firebase';
import {
  subscribeClientAccounts,
  subscribeClientCatalogue,
  subscribeClientServices,
} from './clientAreaService.js';

const dataErrorMessage = (error, action = 'load client area data') => {
  if (error?.code === 'permission-denied' || error?.code === 'firestore/permission-denied') {
    return `You do not have permission to ${action}. Verify that your admins/{uid} document has active: true and role: "admin", and that the deployed Firestore rules are current.`;
  }
  if (error?.code === 'unavailable' || error?.code === 'deadline-exceeded') {
    return `Firebase is currently unavailable. Check your connection and try to ${action} again.`;
  }
  return `Could not ${action}. Check the Firebase configuration, connection, and Firestore rules.`;
};

/** Subscribes to the three client-area collections once for the whole module. */
export default function useClientAreaData() {
  const [state, setState] = useState({ status: 'loading', accounts: [], services: [], catalogue: [], error: '' });

  useEffect(() => {
    if (!db) {
      setState({ status: 'error', accounts: [], services: [], catalogue: [], error: 'Firebase is not configured.' });
      return undefined;
    }

    let active = true;
    const slices = { accounts: [], services: [], catalogue: [] };
    let remaining = 3;
    setState({ status: 'loading', accounts: [], services: [], catalogue: [], error: '' });

    const onSlice = (key) => (records) => {
      if (!active) return;
      slices[key] = records;
      remaining -= 1;
      setState({
        status: remaining === 0 ? 'ready' : 'loading',
        accounts: slices.accounts,
        services: slices.services,
        catalogue: slices.catalogue,
        error: '',
      });
    };
    const onError = (error) => {
      if (!active) return;
      setState((current) => ({ ...current, status: 'error', error: dataErrorMessage(error) }));
    };

    const unsubscribe = [
      subscribeClientAccounts(onSlice('accounts'), onError),
      subscribeClientServices(onSlice('services'), onError),
      subscribeClientCatalogue(onSlice('catalogue'), onError),
    ];

    return () => {
      active = false;
      unsubscribe.forEach((fn) => fn());
    };
  }, []);

  return state;
}

export { dataErrorMessage };
