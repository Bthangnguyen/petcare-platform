import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Photo, Spinner, type PhotoName } from '../components/ui';

/** Home page: the introduction of the platform. Visitors and pet owners see it; the other roles go straight to their work page. */
export default function HomePage() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Landing />;
  if (user.role === 'FACILITY_OWNER') return <Navigate to="/facility/bookings" replace />;
  if (user.role === 'STAFF') return <Navigate to="/staff" replace />;
  if (user.role === 'SYSTEM_ADMINISTRATOR') return <Navigate to="/admin" replace />;
  if (user.role === 'PET_OWNER') return <Landing name={user.fullName} />;
  return (
    <div className="card">
      <h1>Xin chào, {user.fullName}</h1>
      <p>Chức năng của vai trò này sẽ có ở phiên bản sau.</p>
    </div>
  );
}

const SERVICES: { type: string; photo: PhotoName; title: string; text: string }[] = [
  { type: 'GROOMING', photo: 'svc-spa', title: 'Spa và grooming', text: 'Tắm, sấy, cắt tỉa lông và vệ sinh tai.' },
  { type: 'VETERINARY', photo: 'svc-vet', title: 'Thú y', text: 'Khám tổng quát, tiêm phòng, siêu âm.' },
  { type: 'BOARDING', photo: 'svc-hotel', title: 'Lưu trú', text: 'Chỗ nghỉ ấm áp khi bạn đi vắng.' },
];

const STEPS = [
  { title: 'Chọn cơ sở', text: 'Lọc theo khu vực, loại dịch vụ và mức giá. Xem đánh giá của những người đã dùng.' },
  { title: 'Chọn giờ còn trống', text: 'Khung giờ được tính từ ca làm của nhân viên, nên bạn chỉ thấy những giờ thật sự còn trống.' },
  { title: 'Đến đúng hẹn', text: 'Hệ thống nhắc lịch. Sau buổi hẹn, kết quả được ghi vào hồ sơ của bé.' },
];

const RECORD_POINTS = ['Cân nặng và các mũi tiêm theo thời gian', 'Nhắc lịch tiêm lại trước 7 ngày và 1 ngày', 'Mã QR kèm theo mỗi hồ sơ'];
const FACILITY_POINTS = ['Khung giờ tự tính từ ca làm của nhân viên', 'Theo dõi và cập nhật trạng thái lịch hẹn', 'Ghi kết quả dịch vụ vào hồ sơ thú cưng'];

/** Illustration only: a photo in an arch with two small glass cards that float slowly. */
function HeroVisual() {
  return (
    <div className="l-visual" aria-hidden="true">
      <span className="sun-disc" />
      <Photo name="hero" className="arch" />
      <div className="glass float-card fc-a">
        <strong>Khung giờ còn trống</strong>
        <span className="mini-slots">
          <i>09:00</i>
          <i>10:30</i>
          <i>14:00</i>
        </span>
      </div>
      <div className="glass float-card fc-b">
        <Photo name="dog" className="fc-photo" />
        <span>
          <strong>Milo</strong>
          <small>Tiêm lại 10/03/2027</small>
        </span>
      </div>
    </div>
  );
}

function Landing({ name }: { name?: string }) {
  return (
    <>
      <section className="l-hero wrap">
        <div className="l-copy">
          <span className="eyebrow">Nền tảng chăm sóc thú cưng</span>
          {name ? (
            // the wrapper keeps the structure of the old home page: the Katalon object "h1_OwnerGreeting" finds the greeting in div.page-title
            <div className="page-title">
              <h1>Xin chào, {name}</h1>
            </div>
          ) : (
            <h1>
              Chăm sóc <em>thú cưng</em> dễ dàng hơn
            </h1>
          )}
          <p className="lead">
            {name
              ? 'Hôm nay bạn muốn chăm sóc bé thế nào? Chọn một cơ sở còn lịch trống, hoặc xem lại hồ sơ sức khỏe và lịch hẹn của thú cưng.'
              : 'Tìm spa, phòng khám thú y và khách sạn thú cưng gần bạn, xem lịch trống và đặt lịch chỉ trong vài bước. Quản lý hồ sơ sức khỏe của thú cưng với mã QR.'}
          </p>
          <div className="hero-actions">
            {name ? (
              <>
                <Link className="btn btn-lg" to="/facilities">
                  Tìm cơ sở và đặt lịch
                </Link>
                <Link className="btn btn-light btn-lg" to="/pets">
                  Thú cưng của tôi
                </Link>
                <Link className="btn btn-light btn-lg" to="/bookings">
                  Lịch hẹn của tôi
                </Link>
              </>
            ) : (
              <>
                <Link className="btn btn-lg" to="/facilities">
                  Tìm cơ sở
                </Link>
                <Link className="btn btn-light btn-lg" to="/register">
                  Đăng ký miễn phí
                </Link>
                <Link className="btn btn-light btn-lg" to="/login">
                  Đăng nhập
                </Link>
              </>
            )}
          </div>
          <ul className="l-points">
            <li>Đặt lịch theo giờ còn trống</li>
            <li>Hồ sơ sức khỏe cho mỗi bé</li>
            <li>Nhắc lịch tiêm tự động</li>
          </ul>
        </div>
        <HeroVisual />
      </section>

      <section className="l-section wrap" aria-labelledby="services-title">
        <header className="l-head">
          <span className="kicker">Dịch vụ</span>
          <h2 id="services-title">Mọi dịch vụ cho thú cưng ở một nơi</h2>
          <p className="muted">Chỉ hiển thị các cơ sở đã được quản trị viên duyệt.</p>
        </header>
        <div className="svc-grid">
          {SERVICES.map((s) => (
            <Link className="svc-card" key={s.type} to={`/facilities?type=${s.type}`}>
              <Photo name={s.photo} className="svc-img" />
              <span className="svc-text">
                <strong>{s.title}</strong>
                <span>{s.text}</span>
                <span className="svc-more">Xem các cơ sở →</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="l-band" aria-labelledby="steps-title">
        <div className="wrap l-split">
          <Photo name="home" className="l-photo" />
          <div>
            <span className="kicker">Cách hoạt động</span>
            <h2 id="steps-title">Đặt lịch chỉ với ba bước</h2>
            <ol className="steps-list">
              {STEPS.map((s) => (
                <li key={s.title}>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="l-section wrap l-split reverse" aria-labelledby="record-title">
        <div>
          <span className="kicker">Hồ sơ sức khỏe</span>
          <h2 id="record-title">Mọi thông tin của bé trong một hồ sơ</h2>
          <p className="muted">Cơ sở ghi kết quả ngay sau buổi hẹn, bạn xem lại bất cứ lúc nào.</p>
          <ul className="dot-list">
            {RECORD_POINTS.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
        <div className="record glass" aria-hidden="true">
          <div className="record-head">
            <Photo name="dog" className="record-photo" />
            <span>
              <strong>Milo</strong>
              <small>Chó · Poodle · sinh 12/03/2022</small>
            </span>
          </div>
          <dl>
            <div>
              <dt>Cân nặng</dt>
              <dd>6,2 kg</dd>
            </div>
            <div>
              <dt>Vắc-xin dại</dt>
              <dd>Tiêm lại 10/03/2027</dd>
            </div>
            <div>
              <dt>Dị ứng</dt>
              <dd>Thịt gà</dd>
            </div>
          </dl>
        </div>
      </section>

      {!name && (
        <>
          <section className="wrap" aria-labelledby="facility-title">
            <div className="l-dark">
              <div>
                <span className="kicker light">Dành cho cơ sở</span>
                <h2 id="facility-title">Đưa cơ sở của bạn lên Pet Care</h2>
                <ul className="dot-list light">
                  {FACILITY_POINTS.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <Link className="btn btn-lg" to="/register">
                  Tạo tài khoản chủ cơ sở
                </Link>
              </div>
              <Photo name="clinic" className="l-photo" />
            </div>
          </section>

          <section className="l-cta wrap" aria-labelledby="cta-title">
            <div className="glass">
              <h2 id="cta-title">Bắt đầu chỉ mất một phút</h2>
              <p className="muted">Tạo tài khoản miễn phí, thêm hồ sơ cho thú cưng và đặt lịch đầu tiên.</p>
              <div className="hero-actions center-actions">
                <Link className="btn btn-lg" to="/register">
                  Tạo tài khoản
                </Link>
                <Link className="btn btn-light btn-lg" to="/facilities">
                  Xem các cơ sở
                </Link>
              </div>
            </div>
          </section>
        </>
      )}
    </>
  );
}
