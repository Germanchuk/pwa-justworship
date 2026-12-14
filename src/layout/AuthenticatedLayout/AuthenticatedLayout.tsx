import React, { useEffect } from "react";
import { fetchAPI } from "#utils/fetch-api";
import { useDispatch, useSelector } from "react-redux";
import { setUser } from "#modules/AuthenticatedUser/userSlice";
import {ErrorBoundary} from "react-error-boundary";
import { ErrorBoundaryFallback } from "#components";
import { useLocation } from "react-router-dom";
import BottomBar from "../BottomBar/BottomBar";
import HardReloadButton from "../HardReloadButton/HardReloadButton";
import {Container} from "#components";
import { GoogleLinkGate } from "#modules/AuthenticatedUser/GoogleLinkGate";

export default function AuthenticatedLayout({ children }) {
  const dispatch = useDispatch();
  const user = useSelector((state: any) => state.user);
  const location = useLocation();

  useEffect(() => {
    fetchAPI("/users/me", {
      populate: ["bands"],
    })
    .then((data) => {
      dispatch(setUser(data));
    });
  }, []);

  if (!user) {
    return <div>Loading...</div>;
  }

  return (
    <>
      <ErrorBoundary FallbackComponent={ErrorBoundaryFallback} resetKeys={[location.pathname]}>
        <Container>
          {children}
        </Container>
      </ErrorBoundary>
      {/*<HardReloadButton />*/}
      <BottomBar />
      <GoogleLinkGate />
    </>
  );
}
