/**
 * Draws the picture again at most 512 px wide. The new file has no hidden data
 * such as the GPS position where the photo was taken.
 */
export const cleanAvatar = async (file) => {
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error("This picture can't be opened, please choose another one");
  }
  const scale = Math.min(1, 512 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));

  const context = canvas.getContext("2d");
  context.fillStyle = "white"; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not read the picture"))),
      "image/jpeg",
      0.9
    )
  );
};
