import React, { Fragment } from "react";
import { useNavigate } from "react-router-dom";
import classes from "./SimpleNavBar.module.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faUserPlus,
  faRightToBracket,
} from "@fortawesome/free-solid-svg-icons";
import Button from "../Button";
import ThemeSwitcher from "../ThemeSwitcher";

const SimpleNavBar = () => {
  const navigate = useNavigate();
  return (
    <Fragment>
      <li className={`${classes.buttons}`}>
        <ThemeSwitcher />
        <Button
          onClick={() => {
            navigate("/home/register");
          }}
          className={`${classes.btn}`}
          secondary
        >
          <FontAwesomeIcon icon={faUserPlus} />
          <span>Create account</span>
        </Button>
        <Button
          onClick={() => {
            navigate("/home/login");
          }}
          className={`${classes.btn}`}
          primary
        >
          <FontAwesomeIcon icon={faRightToBracket} />
          <span>Log in</span>
        </Button>
      </li>
    </Fragment>
  );
};

export default SimpleNavBar;
