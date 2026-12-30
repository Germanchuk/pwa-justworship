/** Бібліотека патернів користувача в сторі: одна на редактор і на екран «Мої патерни». */
import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { clearUser } from "#modules/AuthenticatedUser/userSlice";
import { patternsApi } from "../data/patternsApi";
import type { Pattern, PatternDraft } from "../domain/pattern";

/** `items: null` — ще не завантажено; `failed` — останнє завантаження не вдалося. */
export type PatternsState = { items: Pattern[] | null; failed: boolean };
const initialState: PatternsState = { items: null, failed: false };

export const loadPatterns = createAsyncThunk("patterns/load", patternsApi.list);
export const createPattern = createAsyncThunk("patterns/create", (draft: PatternDraft) => patternsApi.create(draft));
export const renamePattern = createAsyncThunk("patterns/rename", ({ id, name }: { id: number; name: string }) => patternsApi.rename(id, name));
export const removePattern = createAsyncThunk("patterns/remove", async (id: number) => {
  await patternsApi.remove(id);
  return id;
});

/** Ще не завантажене не чіпаємо: зміна приїде разом з усім. */
const withItems = (state: PatternsState, change: (items: Pattern[]) => Pattern[]): PatternsState => ({ ...state, items: state.items && change(state.items) });

const patternsSlice = createSlice({
  name: "patterns",
  initialState,
  reducers: {},
  extraReducers: (builder) =>
    builder
      .addCase(loadPatterns.fulfilled, (_, { payload }) => ({ items: payload, failed: false }))
      .addCase(loadPatterns.rejected, (state) => ({ ...state, failed: true }))
      .addCase(createPattern.fulfilled, (state, { payload }) => withItems(state, (items) => [...items, payload]))
      .addCase(renamePattern.fulfilled, (state, { payload }) => withItems(state, (items) => items.map((p) => (p.id === payload.id ? payload : p))))
      .addCase(removePattern.fulfilled, (state, { payload }) => withItems(state, (items) => items.filter((p) => p.id !== payload)))
      // Інший користувач на цьому пристрої не бачить чужої бібліотеки.
      .addCase(clearUser, () => initialState),
});

export default patternsSlice.reducer;
