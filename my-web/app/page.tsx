import { palettes } from "./palettes";

export default function Home() {
  return (
    <main className="container">
      <section className="hero">
        <div className="hero-copy">
          <h1>MYLAB<span>SCALE</span></h1>
          <p>รวมคู่สีจากแสง ท้องฟ้า และธรรมชาติ<br />พร้อมรหัสสีให้หยิบไปใช้ในงานออกแบบ</p>
          <a className="button" href="#palettes">สำรวจคู่สี</a>
        </div>
        <div className="print" role="img" aria-label="ภาพพิมพ์พระอาทิตย์สีส้มเหนือเนินเขาสีน้ำเงินบนท้องฟ้าสีเทอร์ควอยซ์">
          <div className="print-art"><i className="sun" /><i className="hill far" /><i className="hill near" /></div>
          <div className="caption"><b>Mylabscale Studio</b><span>Landscape in color</span></div>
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
