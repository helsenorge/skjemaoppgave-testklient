import { describe, expect, it } from 'vitest';
import { createStore, replacePayload, selectEnvironment } from './store';
import { businessIdentifier, exampleBundle, exampleTask, questionnairesFrom, taskFrom } from './task';

describe('editor store', () => {
  it('starts each tab with a separate task and keeps edits local', () => {
    const first = createStore();
    const second = createStore();
    const firstTask = taskFrom(first.getState().editor.payload);
    const secondTask = taskFrom(second.getState().editor.payload);
    expect(businessIdentifier(firstTask)).toBeTruthy();
    expect(businessIdentifier(firstTask)).not.toBe(businessIdentifier(secondTask));
    first.dispatch(replacePayload(exampleBundle()));
    expect(second.getState().editor.payload).toBe(secondTask);
  });

  it('switches test areas without changing the bundle or its business identifier', () => {
    const store = createStore();
    expect(store.getState().editor.environmentId).toBe('test02');
    const payload = exampleBundle();
    store.dispatch(replacePayload(payload));
    store.dispatch(selectEnvironment('test01'));
    const editor = store.getState().editor;
    expect(editor.environmentId).toBe('test01');
    expect(editor.payload).toBe(payload);
    expect(questionnairesFrom(editor.payload).map(q => q.language)).toEqual(['nb', 'nn', 'en']);
    store.dispatch(replacePayload(exampleTask()));
    expect(store.getState().editor.payload.resourceType).toBe('Task');
    expect(store.getState().editor.environmentId).toBe('test01');
  });
});
