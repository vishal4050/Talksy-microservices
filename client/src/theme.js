import { createTheme } from "@mui/material";
import {
  ground,
  ink,
  line,
  muted,
  onlineGreen,
  raspberry,
  raspberryDark,
} from "./constants/color";

const theme = createTheme({
  palette: {
    primary: { main: raspberry, dark: raspberryDark },
    success: { main: onlineGreen },
    text: { primary: ink, secondary: muted },
    background: { default: ground },
    divider: line,
  },
  shape: { borderRadius: 10 },
  typography: {
    // System fonts: the Content-Security-Policy blocks fonts from other sites.
    fontFamily: '"Segoe UI Variable", "Segoe UI", system-ui, Roboto, sans-serif',
    button: { textTransform: "none", fontWeight: 600 },
    h5: { fontWeight: 700 },
    h6: { fontWeight: 700 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 16 } } },
    MuiTooltip: { defaultProps: { arrow: true } },
  },
});

export default theme;
