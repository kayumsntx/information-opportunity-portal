import React from 'react';

interface ResponsiveAdContainerProps {
  desktopVisible?: boolean;
  mobileVisible?: boolean;
  children: React.ReactNode;
}

export default function ResponsiveAdContainer({
  desktopVisible = true,
  mobileVisible = true,
  children,
}: ResponsiveAdContainerProps) {
  if (!desktopVisible && !mobileVisible) return null;

  const visibilityClass =
    desktopVisible && mobileVisible
      ? 'block'
      : desktopVisible
        ? 'hidden md:block'
        : 'block md:hidden';

  return (
    <aside
      aria-label="Advertisement"
      className={`${visibilityClass} w-full max-w-4xl mx-auto my-4 min-h-[90px]`}
    >
      {children}
    </aside>
  );
}
