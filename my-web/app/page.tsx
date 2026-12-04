import { palettes } from "./palettes";

export default function Home() {
  return (
    <main className="container">
      <section className="hero">
        <div className="hero-copy">
          <h1>MYLAB<span>SCALE</span></h1>
          <p>มาย แล็บ สเกล จำหน่ายอุปกรณ์ในห้องแล็บ<br />ที่เดียวครบ จบทุกความต้องการ</p>
          <a className="button" href="#palettes">สำรวจคู่สี</a>
        </div>
        <div className="print">
          <div className="print-art">
            <img
              src="/lab-photo.jpg"
              alt="อุปกรณ์ในห้องแล็บ"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </div>
          <div className="caption">
            <b>Mylabscale Studio</b>
            <span>Mylabscale co.,ltd</span>
          </div>
        </div>
      </section>
      <section id="palettes" className="collection">
        <h2>คลังคู่สี</h2>
        <div className="palette-grid">
          {palettes.map(({ name, english, colors }) => (
            <article key={name}>
              <div className="swatches">{colors.map(color => <span key={color} style={{ backgroundColor: color }} />)}</div>
              <div className="palette-title"><h3>{name}</h3><span lang="en">{english}</span></div>
              <div className="codes">{colors.map(color => <code key={color}>{color}</code>)}</div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
