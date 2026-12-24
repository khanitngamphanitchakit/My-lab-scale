"use client";

import { ActionLabel } from "../action-label";

import { useEffect, useRef, useState } from "react";
import { drawPhoto, encodePhoto } from "./photo";

function cameraMessage(error: unknown) {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError": return "ยังไม่ได้รับสิทธิ์ใช้กล้อง กรุณาอนุญาตกล้องในการตั้งค่าเว็บไซต์ แล้วลองเปิดอีกครั้ง";
    case "NotFoundError": return "ไม่พบกล้อง กรุณาเชื่อมต่อกล้องหรือตรวจการตั้งค่ากล้องบนเครื่อง";
    case "NotReadableError": return "กล้องยังไม่พร้อมใช้งาน กรุณาปิดแอปที่กำลังใช้กล้อง แล้วลองอีกครั้ง";
    default: return "เปิดกล้องไม่ได้ กรุณาตรวจการเชื่อมต่อกล้องแล้วลองอีกครั้ง";
  }
}

type Props = { title?: string; onClose: () => void; onCapture: (file: File) => void; onNativePhoto: (file: File) => void };

export function RepairCamera({ title = "ถ่ายรูปงานซ่อม", onClose, onCapture, onNativePhoto }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [review, setReview] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (review) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    const player = video.current!;
    function release() {
      stream?.getTracks().forEach(track => track.stop());
      player.srcObject = null;
    }
    function interrupted() {
      if (!cancelled) {
        release();
        setReady(false);
        setError("กล้องหยุดส่งภาพ กรุณาเปิดกล้องอีกครั้ง");
      }
    }
    async function open() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(window.isSecureContext ? "เบราว์เซอร์นี้เปิดภาพสดไม่ได้" : "ภาพสดต้องใช้ HTTPS หรือ localhost บนเครื่องที่มีกล้อง");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } },
        });
        if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
        stream.getVideoTracks().forEach(track => track.addEventListener("ended", interrupted));
        player.srcObject = stream;
        await player.play();
      } catch (cause) {
        if (!cancelled) { release(); setError(cameraMessage(cause)); }
      }
    }
    void open();
    return () => {
      cancelled = true;
      stream?.getVideoTracks().forEach(track => track.removeEventListener("ended", interrupted));
      release();
    };
  }, [review, attempt]);

  function startAgain() {
    setReady(false);
    setError("");
    setReview(false);
    setAttempt(value => value + 1);
  }

  function shoot() {
    const player = video.current!;
    try {
      drawPhoto(canvas.current!, player, player.videoWidth, player.videoHeight);
      setReview(true);
    } catch {
      setError("ยังจับภาพไม่ได้ กรุณาเปิดกล้องอีกครั้ง");
    }
  }

  async function confirm() {
    setSaving(true);
    try { onCapture(await encodePhoto(canvas.current!)); }
    catch { setSaving(false); setError("เตรียมรูปไม่ได้ กรุณาถ่ายใหม่"); }
  }

  return <dialog className="repair-camera" ref={dialog} aria-labelledby="repair-camera-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <h2 id="repair-camera-title">{review ? "ตรวจรูปถ่าย" : title}</h2>
    <video ref={video} muted playsInline autoPlay hidden={review || Boolean(error)}
      onPlaying={() => setReady(true)} aria-label="ภาพสดจากกล้อง" />
    <canvas ref={canvas} hidden={!review} aria-label="ภาพที่ถ่ายเพื่อแนบใบงาน" />
    {error && <p className="repair-error" role="alert">{error}</p>}
    {!review && !error && !ready && <p role="status">กำลังเปิดกล้อง กรุณาอนุญาตเมื่อเบราว์เซอร์ถาม</p>}
    <div className="photo-controls">
      {review ? <>
        <button className="button" type="button" disabled={saving} onClick={confirm}><ActionLabel busy={saving} pendingText="กำลังเตรียมรูป…">ใช้รูปนี้</ActionLabel></button>
        <button className="file-button" type="button" disabled={saving} onClick={startAgain}>ถ่ายใหม่</button>
      </> : error ? <>
        <button className="file-button" type="button" onClick={startAgain}>ลองเปิดกล้องอีกครั้ง</button>
        <label className="file-button">ใช้กล้องหรือรูปจากเครื่อง<input type="file" accept="image/*" capture="environment"
          onChange={e => { const file = e.target.files?.[0]; if (file) onNativePhoto(file); }} /></label>
      </> : <button className="button" type="button" disabled={!ready} onClick={shoot}>กดชัตเตอร์</button>}
      <button className="repair-link" type="button" disabled={saving} onClick={onClose}>ยกเลิก</button>
    </div>
  </dialog>;
}
