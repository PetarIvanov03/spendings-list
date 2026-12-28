// Ids of expenses added since the list was last shown: the list lets them light up once.
const ids = new Set<string>();

export const markFresh = (id: string): void => void ids.add(id);
export const isFresh = (id: string): boolean => ids.has(id);
export const clearFresh = (): void => ids.clear();
