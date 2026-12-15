import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { DEFAULT_ENVIRONMENT } from './environments';
import { newTask } from './task';
import type { EnvironmentId, Payload } from './types';

interface EditorState {
  payload: Payload;
  environmentId: EnvironmentId;
}

const editor = createSlice({
  name: 'editor',
  // Generate a new business identifier for each tab, never once at module load.
  initialState: (): EditorState => ({ payload: newTask(), environmentId: DEFAULT_ENVIRONMENT }),
  reducers: {
    replacePayload(state, action: PayloadAction<Payload>) {
      state.payload = action.payload;
    },
    selectEnvironment(state, action: PayloadAction<EnvironmentId>) {
      state.environmentId = action.payload;
    },
  },
});

export const { replacePayload, selectEnvironment } = editor.actions;

// Keep drafts in memory. Exclude credentials, tokens and the Redux DevTools bridge.
export const createStore = () => configureStore({ reducer: { editor: editor.reducer }, devTools: false });
export type AppStore = ReturnType<typeof createStore>;
export type RootState = ReturnType<AppStore['getState']>;
export const useAppSelector = useSelector.withTypes<RootState>();
export const useAppDispatch = useDispatch.withTypes<AppStore['dispatch']>();
