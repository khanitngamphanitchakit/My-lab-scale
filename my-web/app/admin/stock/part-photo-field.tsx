"use client";

import { useEffect, useRef, useState } from "react";
import { RepairCamera } from "../repairs/camera";
import { preparePhoto } from "../repairs/photo";

// A photo for the part form: taken with the camera or chosen from the computer, sent as the form's "photo" field.
export function PartPhotoField({ current }: { current?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const lastUrl = useRef("");
  const [preview, setPreview] = useState("");
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { if (lastUrl.current) URL.revokeObjectURL(lastUrl.current); }, []);

  async function use(file: File, prepared: boolean) {
    setCamera(false);
    setError("");
    try {
      const photo = prepared ? file : await preparePhoto(file);
      const files = new DataTransfer();
      files.items.add(photo);
      input.current!.files = files.files;
      if (lastUrl.current) URL.revokeObjectURL(lastUrl.current);
      lastUrl.current = URL.createObjectURL(photo);
      setPreview(lastUrl.current);
    } catch { setError("อ่านภาพไม่ได้ กรุณาลองใช้ภาพ JPG, PNG หรือ WebP"); }
  }

  function clear() {
    input.current!.value = "";
    setPreview("");
  }

  const shown = preview || current;
  return <div className="part-photo-field">
    <span className="part-photo-label">รูปอะไหล่</span>
    <div className="new-part-photo">
      {/* Local object URLs and the photo route cannot use the Next image optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {shown ? <img src={shown} alt="รูปอะไหล่" /> : <span>ยังไม่มีรูป</span>}
      <div className="photo-controls">
        <button type="button" className="file-button" onClick={() => { setError(""); setCamera(true); }}>{shown ? "ถ่ายรูปใหม่" : "ถ่ายรูป"}</button>
        <label className="file-button">เลือกจากเครื่อง<input type="file" accept="image/*"
          onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void use(file, false); }} /></label>
        {preview && <button type="button" className="repair-link" onClick={clear}>ไม่ใช้รูปนี้</button>}
      </div>
    </div>
    {preview && current && <small>รูปใหม่จะแทนรูปเดิมเมื่อกดบันทึก</small>}
    <input ref={input} type="file" name="photo" hidden tabIndex={-1} aria-hidden="true" />
    {camera && <RepairCamera onClose={() => setCamera(false)} onCapture={file => void use(file, true)}
      onNativePhoto={file => void use(file, false)} />}
    {error && <p className="repair-error" role="alert">{error}</p>}
  </div>;
}
