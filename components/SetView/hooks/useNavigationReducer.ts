// Simplified navigation state machine for SetView keyboard navigation.
// Two states: idle (no cursor) and browsing (cursor visible, optional selection).

export type NavigationState =
  | { mode: 'idle' }
  | { mode: 'browsing'; column: number; index: number; songs: ReadonlySet<string> };

export type NavigationAction =
  | { type: 'FOCUS'; column: number; index: number }
  | { type: 'TOGGLE_SELECT'; filePath: string }
  | { type: 'EXTEND_SELECT'; filePath: string; column: number; index: number }
  | { type: 'CLEAR' }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'UPDATE_POSITION'; column: number; index: number };

export function navigationReducer(state: NavigationState, action: NavigationAction): NavigationState {
  switch (action.type) {
    case 'FOCUS':
      return {
        mode: 'browsing',
        column: action.column,
        index: action.index,
        songs: state.mode === 'browsing' ? state.songs : new Set(),
      };

    case 'TOGGLE_SELECT': {
      if (state.mode !== 'browsing') return state;
      const next = new Set(state.songs);
      if (next.has(action.filePath)) {
        next.delete(action.filePath);
      } else {
        next.add(action.filePath);
      }
      return { ...state, songs: next };
    }

    case 'EXTEND_SELECT': {
      const existing = state.mode === 'browsing' ? state.songs : new Set<string>();
      return {
        mode: 'browsing',
        column: action.column,
        index: action.index,
        songs: new Set([...existing, action.filePath]),
      };
    }

    case 'CLEAR':
      return { mode: 'idle' };

    case 'CLEAR_SELECTION':
      if (state.mode !== 'browsing') return state;
      return { ...state, songs: new Set() };

    case 'UPDATE_POSITION':
      if (state.mode === 'idle') return state;
      return { ...state, column: action.column, index: action.index };

    default:
      return state;
  }
}

// Helper selectors
export function getSelectedSongs(state: NavigationState): ReadonlySet<string> {
  return state.mode === 'browsing' ? state.songs : new Set();
}

export function getFocusedPosition(state: NavigationState): { column: number; index: number } | null {
  return state.mode === 'idle' ? null : { column: state.column, index: state.index };
}
