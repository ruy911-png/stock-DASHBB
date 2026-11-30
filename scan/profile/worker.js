self.onmessage=async ({data})=>{
  try {
    importScripts('./runtime/pyodide.js');
    const py=await loadPyodide({indexURL:new URL('./runtime/',self.location.href).href});
    await py.loadPackage(['numpy','pillow']);
    const response=await fetch('./page.py');
    if(!response.ok) throw Error();
    py.FS.writeFile('photo.jpg',new Uint8Array(data));
    await py.runPythonAsync(await response.text());
    const jpeg=py.FS.readFile('scan.jpg');
    self.postMessage(jpeg.buffer,[jpeg.buffer]);
  } catch { self.postMessage(null); }
};
