/**
 * Compose tous les fournisseurs d'état de l'app, dans cet ordre :
 * SettingsProvider > UserClipsProvider > ContentProvider > RatingsProvider.
 * (ContentProvider lit les réglages et les ajouts personnels.)
 */
import type { ReactNode } from 'react';

import { ContentProvider } from '../data/ContentProvider';
import { RatingsProvider } from './RatingsProvider';
import { SettingsProvider } from './SettingsProvider';
import { UserClipsProvider } from './UserClipsProvider';

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <SettingsProvider>
      <UserClipsProvider>
        <ContentProvider>
          <RatingsProvider>{children}</RatingsProvider>
        </ContentProvider>
      </UserClipsProvider>
    </SettingsProvider>
  );
}
