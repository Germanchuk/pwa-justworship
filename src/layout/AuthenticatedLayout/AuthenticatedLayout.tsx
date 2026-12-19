import React, { useEffect } from "react";
import { fetchAPI } from "#utils/fetch-api";
import { useDispatch, useSelector } from "react-redux";
import { setUser } from "#modules/AuthenticatedUser/userSlice";
import {ErrorBoundary} from "react-error-boundary";
import { ErrorBoundaryFallback } from "#components";
import { useLocation, useNavigate } from "react-router-dom";
import { Routes } from "#constants/routes";
import BottomBar from "../BottomBar/BottomBar";
import HardReloadButton from "../HardReloadButton/HardReloadButton";
import {Container} from "#components";
import { GoogleLinkGate } from "#modules/AuthenticatedUser/GoogleLinkGate";

export default function AuthenticatedLayout({ children }) {
  const dispatch = useDispatch();
  const user = useSelector((state: any) => state.user);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    fetchAPI("/users/me", {
      populate: ["bands"],
    })
    .then((data) => {
      dispatch(setUser(data));
    })
    .catch((error) => {
      // Сервер не визнав вхід: акаунт видалено, заблоковано чи злито. Без цього
      // екран навіки лишався на «Loading...», а з іконки на iPhone до входу не
      // дістатись (`ACC-12`). 401 приходить лише онлайн — офлайн відповідає кеш.
      if (error?.status === 401) navigate(Routes.Login, { replace: true });
    });
  }, []);

  // Бар не чекає на користувача (`APP-33`): вкладки знають своє з адреси,
  // тож стоять уже тоді, коли сторінка ще чекає на `/users/me`.
  return (
    <>
      <ErrorBoundary FallbackComponent={ErrorBoundaryFallback} resetKeys={[location.pathname]}>
        <Container>
          {user ? children : <div>Loading...</div>}
        </Container>
      </ErrorBoundary>
      {/*<HardReloadButton />*/}
      <BottomBar />
      {user && <GoogleLinkGate />}
    </>
  );
}
