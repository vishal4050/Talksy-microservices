import { styled } from "@mui/material";
import { grayColor, matBlack, raspberry } from "../../constants/color";

const VisuallyHiddenInput = styled("input")({
  border: 0,
  clip: "rect(0 0 0 0)",
  height: 1,
  margin: -1,
  overflow: "hidden",
  padding: 0,
  position: "absolute",
  whiteSpace: "nowrap",
  width: 1,
});

const InputBox = styled("input")`
  flex: 1;
  min-width: 0;
  height: 2.75rem;
  border: 1px solid transparent;
  outline: none;
  padding: 0 1.25rem;
  border-radius: 1.5rem;
  background-color: ${grayColor};
  font: inherit;
  &:focus {
    border-color: ${raspberry};
  }
`;

const SearchField = styled("input")`
  padding: 1rem 2rem;
  width: 20vmax;
  border: none;
  outline: none;
  border-radius: 1.5rem;
  background-color: ${grayColor};
  font-size: 1.1rem;
`;

const CurveButton = styled("button")`
  border-radius: 1.5rem;
  padding: 1rem 2rem;
  border: none;
  outline: none;
  cursor: pointer;
  background-color: ${matBlack};
  color: white;
  font-size: 1.1rem;
  &:hover {
    background-color: rgba(0, 0, 0, 0.8);
  }
`;

export {
  CurveButton,
  SearchField,
  InputBox,
  VisuallyHiddenInput,
};
