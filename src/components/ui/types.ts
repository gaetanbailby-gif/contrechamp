import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

/** Nom d'icône Ionicons (seul jeu d'icônes de l'interface). */
export type IconName = ComponentProps<typeof Ionicons>['name'];
