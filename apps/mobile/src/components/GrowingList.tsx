import React, { createContext, useContext, useRef, useState } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';
import { ROW_PAGE, shouldGrow } from '../utils/growRows';

const RowLimit = createContext(ROW_PAGE);

/**
 * A page whose long lists (GrowingRows) are drawn a part at a time while scrolling.
 * shortcut: rows already drawn stay in memory; use a FlatList for the page if lists of thousands are scrolled to the end.
 */
export function GrowingScrollView({ children, ...props }: ScrollViewProps) {
  const [limit, setLimit] = useState(ROW_PAGE);
  const grownAt = useRef<number | null>(null);
  return (
    <ScrollView
      {...props}
      scrollEventThrottle={100}
      onScroll={({ nativeEvent: e }) => {
        const pageHeight = e.contentSize.height;
        if (!shouldGrow({ offsetY: e.contentOffset.y, viewHeight: e.layoutMeasurement.height, pageHeight }, grownAt.current)) return;
        grownAt.current = pageHeight;
        setLimit((n) => n + ROW_PAGE);
      }}
    >
      <RowLimit.Provider value={limit}>{children}</RowLimit.Provider>
    </ScrollView>
  );
}

export function GrowingRows<T>({ rows, children }: { rows: readonly T[]; children: (row: T, idx: number) => React.ReactNode }) {
  return <>{rows.slice(0, useContext(RowLimit)).map(children)}</>;
}
