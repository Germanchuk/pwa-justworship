import "./App.css";
import { Navigate, Route, Routes as RouterRoutes, useLocation } from "react-router-dom";

import PublicLayout from "#layout/PublicLayout/PublicLayout";
import ProtectedRoute from "#layout/ProtectedRoute/ProtectedRoute";
import BandLayout from "#modules/Band/BandLayout";

import CreateSong from "#views/CreateSong/CreateSong";
import Login from "#views/Login/Login";
import SingleSong from "#views/SingleSong/SingleSong";
import FromScratch from "#views/FromScratch/FromScratch";
import Preferences from "#views/Preferences/Preferences";
import Patterns from "#views/Patterns/Patterns";
import JoinChurch from "#views/JoinChurch/JoinChurch";
import { Routes } from "#constants/routes";
import CreateChurch from "#views/CreateChurch/CreateChurch";
import SingleChurch from "#views/SingleChurch/SingleChurch";
import JoinBand from "#views/JoinBand/JoinBand";
import CreateBand from "#views/CreateBand/CreateBand";
import BandSongs from "#views/BandSongs/BandSongs";
import BandsHome from "#views/BandsHome/BandsHome";
import BandHome from "#views/BandHome/BandHome";
import BandLists from "#views/BandLists/BandLists";
import BandMembers from "#views/BandMembers/BandMembers";
import AudioHost from "#views/AudioHost/AudioHost";
import SingleShedule from "#views/SingleSchedule/SingleShedule";
import Gathering from "#views/Gathering/Gathering";
import Landing from "#views/Landing/Landing";
import SearchSongs from "#views/SearchSongs/SearchSongs";
import GoogleReturn from "#views/GoogleReturn/GoogleReturn";
import Invite from "#views/Invite/Invite";
import Privacy from "#views/Privacy/Privacy";
import { ForcedUpdateScreen } from "#components";
import { useTelemetry } from "@/lib/telemetry/useTelemetry";

function Router() {
  const location = useLocation();
  useTelemetry();

  return (
    // Колонка на всю висоту екрана: місце під нижній бар займає свою висоту,
    // решту (а на пісні — весь екран) забирає Container сторінки.
    <div className={"min-h-dvh flex flex-col"}>
      <RouterRoutes location={location}>
        <Route path="/" element={<ProtectedRoute />}>
          {/* Головний екран — усі гурти юзера. */}
          <Route index element={<BandsHome />} />
          <Route path={Routes.Preferences} element={<Preferences />} />
          <Route path={Routes.Patterns} element={<Patterns />} />
          <Route path={Routes.SearchSongs} element={<SearchSongs />} />
          <Route path={Routes.JoinBand} element={<JoinBand />} />
          <Route path={Routes.CreateBand} element={<CreateBand />} />
          <Route path={Routes.JoinChurch} element={<JoinChurch />} />
          <Route path={Routes.CreateChurch} element={<CreateChurch />} />
          <Route path={Routes.SingleChurch} element={<SingleChurch />} />

          {/* Усе band-scoped: `BandLayout` звіряє `:bandId` зі списком
              гуртів юзера й роздає гурт нижче через контекст. */}
          <Route path={Routes.Band} element={<BandLayout />}>
            <Route index element={<BandHome />} />
            <Route path="members" element={<BandMembers />} />
            <Route path="audio-host" element={<AudioHost />} />
            <Route path="songs" element={<BandSongs />} />
            <Route path="songs/new" element={<CreateSong />} />
            <Route path="songs/new/from-scratch" element={<FromScratch />} />
            {/* `:mode?` — один і той самий елемент на всі три режими: інакше
                перемикання режиму розмонтувало б редактор і перепідключало
                Yjs-документ. Невідомий сегмент `SingleSong` сам зводить на
                канонічний шлях читання. */}
            <Route path="songs/:songId/:mode?" element={<SingleSong />} />
            <Route path="lists" element={<BandLists />} />
            <Route path="lists/new" element={<SingleShedule />} />
            {/* Статичний сегмент ранжується вище за `:mode?` нижче, тож
                окремий екран зібрання не перехоплює адрес самого списку. */}
            <Route path="lists/:listId/gathering" element={<Gathering />} />
            {/* Та сама пісня, але в контексті списку (`APP-37`). */}
            <Route path="lists/:listId/songs/:songId/:mode?" element={<SingleSong />} />
            {/* `:mode?` — один елемент на читання і правку, як у пісні: інакше
                перемикання режиму розмонтувало б сторінку й перечитувало
                список із сервера. Невідомий сегмент = читання. */}
            <Route path="lists/:listId/:mode?" element={<SingleShedule />} />
          </Route>
        </Route>
        <Route element={<PublicLayout />}>
          <Route path="/login" element={<Login />} />
          {/* Реєстрації з полями немає: акаунт — з першого входу через Google (`ACC-24`). */}
          <Route path="/register" element={<Navigate to={Routes.Login} replace />} />
          <Route path={Routes.GoogleReturn} element={<GoogleReturn />} />
          <Route path={Routes.Privacy} element={<Privacy />} />
          <Route path={Routes.Invite} element={<Invite />} />
        </Route>
        <Route path="/landing" element={<Landing />} />
      </RouterRoutes>
      {/* Поверх усіх екранів, і поза входом теж (`APP-22`). */}
      <ForcedUpdateScreen />
    </div>
  );
}

export default Router;
