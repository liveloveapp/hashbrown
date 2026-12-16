'use client';

import { useState } from 'react';
import { type Section, toggleSection } from './menu.models';
import { NavigationList } from './NavigationList';

/** The API package list and its currently expanded section. */
export function ApiMenuWindow({
  sections: initialSections,
}: {
  sections: Section[];
}) {
  const [sections, setSections] = useState(initialSections);
  return (
    <NavigationList
      sections={sections}
      onChange={(section) =>
        setSections((current) => toggleSection(current, section.title))
      }
    />
  );
}
