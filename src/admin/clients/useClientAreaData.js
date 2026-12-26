import { useEffect, useState } from 'react';
import { db } from '../../firebase';
import {
  subscribeClientAccounts,
  subscribeClientServices,
} from './clientAreaService.js';
import { deriveCatalogueFromServices } from './clientAreaUtils.js';
import { subscribeFinanceTransactions } from '../finance/financeService.js';

const dataErrorMessage = (error, action = 'load client area data') => {
  if (error?.code === 'permission-denied' || error?.code === 'firestore/permission-denied') {
    return `You do not have permission to ${action}. Verify that your admins/{uid} document has active: true and role: "admin", and that the deployed Firestore rules are current.`;
  }
  if (error?.code === 'unavailable' || error?.code === 'deadline-exceeded') {
    return `Firebase is currently unavailable. Check your connection and try to ${action} again.`;
  }
  return `Could not ${action}. Check the Firebase configuration, connection, and Firestore rules.`;
};

/** Subscribes to client accounts, services and linked finance transactions; catalogue is derived from services. */
export default function useClientAreaData() {
  const [state, setState] = useState({ status: 'loading', accounts: [], services: [], catalogue: [], transactions: [], error: '' });

  useEffect(() => {
    if (!db) {
      setState({ status: 'error', accounts: [], services: [], catalogue: [], transactions: [], error: 'Firebase is not configured.' });
      return undefined;
    }

    let active = true;
    const slices = { accounts: [], services: [], transactions: [] };
    let remaining = 3;
    setState({ status: 'loading', accounts: [], services: [], catalogue: [], transactions: [], error: '' });

    const onSlice = (key) => (records) => {
      if (!active) return;
      slices[key] = records;
      remaining -= 1;
      setState({
        status: remaining === 0 ? 'ready' : 'loading',
        accounts: slices.accounts,
        services: slices.services,
        catalogue: deriveCatalogueFromServices(slices.services),
        transactions: slices.transactions,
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
      subscribeFinanceTransactions(onSlice('transactions'), onError, { max: 500 }),
    ];

    return () => {
      active = false;
      unsubscribe.forEach((fn) => fn());
    };
  }, []);

  return state;
}

export { dataErrorMessage };
