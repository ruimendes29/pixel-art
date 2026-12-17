import {
  faCircleNotch,
  faArrowRight,
  faDownload,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import React, { Fragment, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useDispatch } from "react-redux";
import { Link, Route, Routes } from "react-router-dom";
import Button from "../../components/UI/Button";
import useHttp, { COMMON_URL } from "../../hooks/use-http";
import { userManagementActions } from "../../store/redux-store";
import classes from "./Home.module.css";
import Login from "./Login";
import PracticeGrid from "./PracticeGrid";
import Register from "./Register";

const Home = () => {
  const dispatchRedux = useDispatch();
  const [, sendHttpRequest] = useHttp();
  const [name, setName] = useState("Guest");
  const logged = useSelector((state: any) => state.userManagement.logged);

  useEffect(() => {
    if (logged && localStorage.getItem("token")) {
      const getUserName = async () => {
        const res = await sendHttpRequest({
          url: `${COMMON_URL}/users/name?key=${localStorage.getItem("token")}`,
          headers: { "Content-Type": "application/json" },
        });

        setName(res.username);
      };
      getUserName();
    }
    if (!logged) {
      setName("Guest");
    }
  }, [logged, sendHttpRequest]);

  return (
    <Routes>
      <Route
        path={""}
        element={
          <section className={classes.hero}>
            <div className={classes.intro}>
              {!logged ? (
                <Fragment>
                  <h1 className={classes.title}>
                    Draw <span>pixel art</span>
                    <br />
                    in your browser.
                  </h1>
                  <p className={classes.lead}>
                    Paint on the grid, or open the free editor to start your own
                    drawing.
                  </p>
                  <div className={classes.btns}>
                    <Button
                      onClick={() =>
                        dispatchRedux(userManagementActions.handleGuest())
                      }
                      className={classes.btn}
                      primary
                    >
                      Enter as guest <FontAwesomeIcon icon={faArrowRight} />
                    </Button>
                  </div>
                  <p className={classes.note}>
                    <FontAwesomeIcon icon={faDownload} /> Export PNG and SVG
                    without an account.
                  </p>
                </Fragment>
              ) : (
                <Fragment>
                  <h1 className={classes.title}>
                    Hi,{" "}
                    {name || (
                      <FontAwesomeIcon
                        className="fa-spin"
                        icon={faCircleNotch}
                      />
                    )}
                  </h1>
                  <p className={classes.lead}>
                    Start a new drawing in Projects, or see what others have
                    shared in the Community.
                  </p>
                  <div className={classes.btns}>
                    <Link to="/projects/null">
                      <Button
                        className={classes.btn}
                        primary
                      >
                        Projects
                      </Button>
                    </Link>
                    <Link to="/community">
                      <Button
                        className={classes.btn}
                        secondary
                      >
                        Community
                      </Button>
                    </Link>
                  </div>
                </Fragment>
              )}
            </div>
            <PracticeGrid />
          </section>
        }
      />
      <Route
        path={"login"}
        element={
          <div className={classes.form}>
            <h1 className={classes["form-title"]}>Log in</h1>
            <Login />
          </div>
        }
      />
      <Route
        path={"register"}
        element={
          <div className={classes.form}>
            <h1 className={classes["form-title"]}>Create account</h1>
            <Register />
          </div>
        }
      />
    </Routes>
  );
};

export default Home;
