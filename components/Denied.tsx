export default function Denied({ expired }: { expired?: boolean }) {
  return (
    <div className="wrap" style={{ maxWidth: 560, marginTop: "12vh" }}>
      <div className="card stack">
        <h2>Kirish uchun shaxsiy havola kerak</h2>
        <p className="muted">
          Bu sahifa faqat taklif qilingan foydalanuvchilar uchun. Administrator bergan shaxsiy havolani oching. Havola bir marta ochilgandan keyin shu brauzer sizni eslab qoladi.
        </p>
        <p className="note">{expired ? "Ochilgan havola ishlamayapti: u o‘chirilgan yoki yangilangan. " : ""}Havolangiz ishlamay qolgan bo‘lsa, administratordan yangisini so‘rang.</p>
      </div>
    </div>
  );
}
