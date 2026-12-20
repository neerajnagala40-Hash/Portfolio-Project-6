/*
 * TripWeave image pipeline (Gulp + gulp-imagemin), adapted from Project 1.
 *
 * assets/img/   = image sources we edit (commented, readable SVGs, photos)
 * public/img/   = optimised copies that Vite serves and the app uses
 *
 * DECISION: run by hand (`npm run images`) and the output committed, not
 * run on every Render build. gulp-imagemin's JPEG/PNG plugins download
 * native binaries at install time; keeping them out of the deploy build
 * means a failed binary download can never break the live site.
 *
 * DECISION: `gulpfile.mjs`, because gulp-imagemin v9 is an ES module only.
 * Every task is a named function declaration (project rule; names also show
 * in Gulp's log).
 */
import gulp from 'gulp';
import imagemin, { svgo, mozjpeg, optipng } from 'gulp-imagemin';

const { src, dest, watch, series } = gulp;

const paths = {
  images: 'assets/img/**/*.{svg,jpg,jpeg,png}',
  output: 'public/img'
};

/*
 * `encoding: false`: Gulp 5 reads files as UTF-8 text by default, which
 * corrupts binary images. SVGO keeps the viewBox (needed for scaling) and
 * the <title> (the accessible name).
 */
function optimiseImages() {
  return src(paths.images, { encoding: false })
    .pipe(imagemin([
      svgo({ plugins: [{ name: 'preset-default', params: { overrides: { removeViewBox: false, removeTitle: false } } }] }),
      mozjpeg({ quality: 78, progressive: true }),
      optipng({ optimizationLevel: 5 })
    ], { verbose: true }))
    .pipe(dest(paths.output));
}

function watchImages() {
  watch(paths.images, optimiseImages);
}

export { optimiseImages as images };
export default series(optimiseImages, watchImages);
