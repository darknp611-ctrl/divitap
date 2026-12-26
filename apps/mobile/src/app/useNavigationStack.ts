import { useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import { backAction } from '@divitap/core';
import type { MainTab, Route } from '../types/navigation';

/** Which screen is open, what is open inside a tab, and Android's back button. */
export function useNavigationStack() {
  const [routeStack, setRouteStack] = useState<Route[]>([{ name: 'tabs', tab: 'home' }]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const currentRoute = routeStack[routeStack.length - 1];

  const goBack = () => {
    setRouteStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const selectTab = (tab: MainTab) => {
    setSelectedGroupId(null);
    setSelectedFriendId(null);
    setRouteStack([{ name: 'tabs', tab }]);
  };

  // Android's back button and gesture. Registered once, so an open sheet, which registers later, is asked first.
  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    const action = backAction({
      depth: routeStack.length,
      tab: currentRoute.name === 'tabs' ? currentRoute.tab : null,
      detailOpen: currentRoute.name === 'tabs' && (currentRoute.tab === 'groups' ? selectedGroupId !== null : currentRoute.tab === 'friends' && selectedFriendId !== null),
    });
    if (action === 'exit') return false;
    if (action === 'pop') goBack();
    else if (action === 'home') selectTab('home');
    else {
      setSelectedGroupId(null);
      setSelectedFriendId(null);
    }
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => backRef.current());
    return () => sub.remove();
  }, []);

  return { routeStack, setRouteStack, currentRoute, selectedGroupId, setSelectedGroupId, selectedFriendId, setSelectedFriendId, joinCode, setJoinCode, goBack, selectTab };
}

export type Navigation = ReturnType<typeof useNavigationStack>;
