const { generateDesktopIcons } = require('./make-desktop-ico.cjs');

generateDesktopIcons()
  .then(() => {
    console.log('Icon generation complete. Now run `npm run build:desktop` to rebuild installers.');
  })
  .catch((err) => {
    console.error('Failed to generate icon:', err);
    process.exit(1);
  });
