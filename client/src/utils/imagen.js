// Reduce la foto en el navegador antes de enviarla: viaja más rápido y gasta menos cupo.
const LADO_MAXIMO = 1280;
const MAX_ARCHIVO = 25 * 1024 * 1024; // 25 MB antes de reducir

export async function prepararImagen(archivo) {
  if (!archivo || !archivo.type.startsWith("image/")) {
    throw new Error("Ese archivo no es una imagen.");
  }
  if (archivo.size > MAX_ARCHIVO) {
    throw new Error("La foto es demasiado grande (máximo 25 MB).");
  }

  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((resolver, rechazar) => {
      const i = new Image();
      i.onload = () => resolver(i);
      i.onerror = () => rechazar(new Error("No se pudo abrir la foto. Prueba con otra (JPG o PNG)."));
      i.src = url;
    });

    const escala = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala));
    lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const ctx = lienzo.getContext("2d");
    ctx.fillStyle = "#fff"; // fondo blanco para PNG transparentes
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);

    const dataUrl = lienzo.toDataURL("image/jpeg", 0.85);
    return { dataUrl, mimeType: "image/jpeg", data: dataUrl.split(",")[1] };
  } finally {
    URL.revokeObjectURL(url);
  }
}
