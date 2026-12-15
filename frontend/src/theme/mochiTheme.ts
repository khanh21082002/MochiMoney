import { createTheme, ThemeOptions } from '@mui/material/styles';

export function buildMochiTheme(mode: 'light' | 'dark') {
  const isDark = mode === 'dark';

  const options: ThemeOptions = {
    palette: {
      mode,
      primary: {
        main: isDark ? '#F59BB5' : '#EE7B9B',
        light: '#FAD1DE',
        dark: '#D45A7D',
        contrastText: '#FFFFFF',
      },
      secondary: {
        main: isDark ? '#BDA4FF' : '#9B82E8',
        light: '#DDD1FB',
        dark: '#7A5FD3',
        contrastText: '#FFFFFF',
      },
      success: {
        main: isDark ? '#6EE0B8' : '#3EBC8F',
        light: '#C9F5E5',
        dark: '#2A9570',
      },
      warning: {
        main: isDark ? '#F8BF5A' : '#F0A228',
        light: '#FDE9C4',
        dark: '#C97E0C',
      },
      error: {
        main: isDark ? '#F68696' : '#E86175',
        light: '#FDD4DA',
        dark: '#C44257',
      },
      background: {
        default: isDark ? '#1B1624' : '#FFF9F5',
        paper: isDark ? '#272034' : '#FFFFFF',
      },
      text: {
        primary: isDark ? '#F7EFFA' : '#3B3049',
        secondary: isDark ? '#C5B8D6' : '#756887',
      },
      divider: isDark ? '#382E49' : '#F2E6EE',
    },
    typography: {
      fontFamily: `'Nunito', 'Quicksand', -apple-system, BlinkMacSystemFont, sans-serif`,
      h1: { fontWeight: 800, letterSpacing: '-0.02em' },
      h2: { fontWeight: 800, letterSpacing: '-0.02em' },
      h3: { fontWeight: 700, letterSpacing: '-0.015em' },
      h4: { fontWeight: 700 },
      h5: { fontWeight: 700 },
      h6: { fontWeight: 700 },
      button: {
        textTransform: 'none',
        fontWeight: 700,
      },
    },
    shape: {
      borderRadius: 16,
    },
    components: {
      MuiButton: {
        styleOverrides: {
          root: {
            borderRadius: 14,
            padding: '9px 18px',
            boxShadow: 'none',
            '&:hover': {
              boxShadow: isDark
                ? '0 6px 18px rgba(245, 155, 181, 0.22)'
                : '0 6px 18px rgba(238, 123, 155, 0.28)',
            },
          },
          containedPrimary: {
            background: isDark
              ? 'linear-gradient(135deg, #F59BB5 0%, #C59BFA 100%)'
              : 'linear-gradient(135deg, #F28BA8 0%, #B396F5 100%)',
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
            borderRadius: 20,
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 24,
            border: `1px solid ${isDark ? '#382E49' : '#F2E6EE'}`,
            boxShadow: isDark
              ? '0 24px 64px rgba(0, 0, 0, 0.5)'
              : '0 24px 64px rgba(133, 98, 128, 0.18)',
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 14,
            backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#FFFDFB',
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 10,
            fontWeight: 700,
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            fontWeight: 700,
            textTransform: 'none',
            minHeight: 44,
          },
        },
      },
    },
  };

  return createTheme(options);
}
