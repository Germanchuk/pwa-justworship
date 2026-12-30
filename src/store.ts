import { configureStore } from "@reduxjs/toolkit";
import userReducer from "#modules/AuthenticatedUser/userSlice";
import notificationsSlice from "#layout/slices/notificationsSlice";
import viewConfigSlice from "#layout/slices/viewConfigSlice";
import songSlice from "#modules/SingleSong/redux/songSlice";
import patternsSlice from "#modules/Patterns/state/patternsSlice";

const store = configureStore({
  reducer: {
    user: userReducer,
    notifications: notificationsSlice,
    viewConfig: viewConfigSlice,
    song: songSlice,
    patterns: patternsSlice,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export default store;
