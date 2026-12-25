import { validationResult } from "express-validator";
import { ErrorHandler } from "./errors.js";

export { body, param, query } from "express-validator";

export const validate = (...rules) => [
  ...rules,
  (req, _res, next) => {
    const errors = validationResult(req).array();
    if (!errors.length) return next();
    const messages = [...new Set(errors.map((error) => error.msg))];
    next(new ErrorHandler(messages.join(", "), 400));
  },
];
