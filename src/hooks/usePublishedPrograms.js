import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';

export const PROGRAM_AREAS = {
  digitalSkills: 'digital-skills',
  stemRobotics: 'stem-robotics',
};

export default function usePublishedPrograms(programArea = PROGRAM_AREAS.digitalSkills) {
  const [state, setState] = useState({ status: 'loading', records: [], error: '' });

  useEffect(() => {
    if (!db) {
      setState({ status: 'error', records: [], error: 'Firebase is not configured.' });
      return undefined;
    }

    setState({ status: 'loading', records: [], error: '' });
    return onSnapshot(
      query(collection(db, 'trainingAnnouncements'), where('published', '==', true)),
      (snapshot) => {
        const records = snapshot.docs
          .map((item) => ({ ...item.data(), id: item.id }))
          .filter((item) => programArea === PROGRAM_AREAS.digitalSkills
            ? !item.programArea || item.programArea === PROGRAM_AREAS.digitalSkills
            : item.programArea === programArea)
          .sort((a, b) => String(a.startDate || '9999-12-31').localeCompare(String(b.startDate || '9999-12-31')));
        setState({ status: records.length ? 'ready' : 'empty', records, error: '' });
      },
      (error) => setState({
        status: 'error',
        records: [],
        error: error?.code === 'permission-denied'
          ? 'Published programmes could not be loaded. Check the public Firestore rules.'
          : 'Published programmes could not be loaded. Check your connection and Firebase configuration.',
      }),
    );
  }, [programArea]);

  return state;
}
