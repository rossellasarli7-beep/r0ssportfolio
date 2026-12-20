import sharp from 'sharp';

const MARK_WIDTH = 110;
const MARK_HEIGHT = 15;
const signature = `
  <rect width="${MARK_WIDTH}" height="${MARK_HEIGHT}" rx="2" fill="#161412" fill-opacity=".52"/>
  <g fill="none" stroke="#fff" stroke-opacity=".92" stroke-width=".95" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="9" cy="7.5" r="4"/>
    <path d="M10.3 6a1.9 1.9 0 1 0 0 3M17 11V4h2.7a1.75 1.75 0 0 1 0 3.5H17m2.2 0L22 11
      M26.5 4C23.2 4 23.2 11 26.5 11S29.8 4 26.5 4Z
      M36 4.7C31.8 2.1 29.8 6.6 33.8 7.5S35.8 13 31.6 10.2
      M43 4.7C38.8 2.1 36.8 6.6 40.8 7.5S42.8 13 38.6 10.2
      M50 4h-4.4v7H50m-4.4-3.5h3.6M53 4v7h4.3M60 4v7h4.3
      M66 11l2.6-7 2.6 7m-4.4-2.2h3.6
      M81 4.7C76.8 2.1 74.8 6.6 78.8 7.5S80.8 13 76.6 10.2
      M83 11l2.6-7 2.6 7m-4.4-2.2h3.6
      M91 11V4h2.7a1.75 1.75 0 0 1 0 3.5H91m2.2 0L96 11M99 4v7h4.3M106 4v7"/>
  </g>`;

export async function watermarkedPhoto(input) {
  const { data, info: { width, height, channels } } = await sharp(input, { limitInputPixels: 40_000_000 })
    .autoOrient()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });

  const scale = Math.min(Math.max(width * .22, 84) / MARK_WIDTH, width * .8 / MARK_WIDTH, height * .25 / MARK_HEIGHT);
  const inset = Math.min(width, height) * .025;
  const left = width - MARK_WIDTH * scale - inset;
  const top = height - MARK_HEIGHT * scale - inset;
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <g transform="translate(${left} ${top}) scale(${scale})">${signature}</g>
  </svg>`);

  return sharp(data, { raw: { width, height, channels } })
    .composite([{ input: overlay }])
    .webp({ quality: 86 })
    .toBuffer();
}
