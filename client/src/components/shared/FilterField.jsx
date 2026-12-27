import { Search as SearchIcon } from "@mui/icons-material";
import { InputAdornment, TextField } from "@mui/material";
import React from "react";

const FilterField = ({ value, onChange, label, ...props }) => (
  <TextField
    fullWidth
    size="small"
    placeholder={label}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    inputProps={{ "aria-label": label }}
    InputProps={{
      startAdornment: (
        <InputAdornment position="start">
          <SearchIcon fontSize="small" />
        </InputAdornment>
      ),
    }}
    {...props}
  />
);

export default FilterField;
