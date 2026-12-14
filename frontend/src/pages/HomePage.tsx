import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { get, type BookingView, type Pet } from '../api';
import { useAuth } from '../auth';
import { PageTitle, Spinner } from '../components/ui';
import { formatDate } from '../format';

/** Main screen. Visitor: introduction. Pet owner: pets, next appointments and shortcuts. Facility owner: the bookings of the facility. */
export default function HomePage() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Visitor />;
  if (user.role === 'FACILITY_OWNER') return <Navigate to="/facility/bookings" replace />;
  if (user.role === 'STAFF') return <Navigate to="/staff" replace />;
  if (user.role === 'SYSTEM_ADMINISTRATOR') return <Navigate to="/admin" replace />;
  if (user.role === 'PET_OWNER') return <OwnerHome name={user.fullName} />;
  return (
    <div className="card">
      <h1>Xin chào, {user.fullName}</h1>
      <p>Chức năng của vai trò này sẽ có ở phiên bản sau.</p>
    </div>
  );
}

const FEATURES = [
  { icon: '📅', title: 'Đặt lịch theo giờ còn trống', text: 'Khung giờ được tính từ ca làm thật của nhân viên, không lo trùng lịch.' },
  { icon: '📋', title: 'Một hồ sơ cho mỗi bé', text: 'Cân nặng, tiêm phòng và kết quả dịch vụ được cơ sở ghi thẳng vào hồ sơ.' },
  { icon: '⏰', title: 'Không quên mũi tiêm', text: 'Hệ thống tự tạo nhắc lịch và báo trước 7 ngày và 1 ngày.' },
];

/** Decoration of the home page: a pet card, a calendar and paw prints (no text). */
function HeroArt() {
  const paw = (x: number, y: number, size: number, opacity: number) => (
    <g transform={`translate(${x} ${y}) scale(${size / 64})`} fill="#fff" opacity={opacity}>
      <ellipse cx="14" cy="27" rx="7" ry="9" />
      <ellipse cx="26" cy="15" rx="7" ry="9" />
      <ellipse cx="40" cy="15" rx="7" ry="9" />
      <ellipse cx="52" cy="27" rx="7" ry="9" />
      <path d="M33 30c-9 0-19 13-19 20 0 5 4 7 8 7 4 0 7-3 11-3s7 3 11 3c4 0 8-2 8-7 0-7-10-20-19-20z" />
    </g>
  );
  return (
    <div className="hero-art" aria-hidden="true">
      <svg viewBox="0 0 340 280">
        <circle cx="180" cy="140" r="132" fill="#fff" opacity=".1" />
        {paw(12, 16, 54, 0.35)}
        {paw(272, 214, 46, 0.3)}
        {paw(30, 208, 34, 0.22)}
        <g transform="rotate(-6 160 140)">
          <rect x="74" y="52" width="176" height="186" rx="22" fill="#fff" />
          <circle cx="122" cy="103" r="27" fill="#fff3d9" />
          <text x="122" y="115" fontSize="32" textAnchor="middle">🐶</text>
          <rect x="160" y="88" width="66" height="11" rx="5.5" fill="#0f766e" />
          <rect x="160" y="108" width="46" height="9" rx="4.5" fill="#cfe7e3" />
          <rect x="96" y="148" width="132" height="10" rx="5" fill="#e2eeec" />
          <rect x="96" y="170" width="104" height="10" rx="5" fill="#e2eeec" />
          <rect x="96" y="196" width="64" height="24" rx="12" fill="#0f766e" />
        </g>
        <g transform="rotate(8 260 90)">
          <rect x="222" y="54" width="82" height="80" rx="18" fill="#f59e0b" />
          <rect x="236" y="80" width="54" height="40" rx="8" fill="#fff" />
          <rect x="243" y="68" width="7" height="18" rx="3.5" fill="#fff" />
          <rect x="276" y="68" width="7" height="18" rx="3.5" fill="#fff" />
          <path d="M250 100l10 10 18-19" fill="none" stroke="#0f766e" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    </div>
  );
}

function Visitor() {
  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Chăm sóc <span style={{ whiteSpace: 'nowrap' }}>thú cưng</span> dễ dàng hơn
          </h1>
          <p>Tìm spa, phòng khám thú y và khách sạn thú cưng gần bạn, xem lịch trống và đặt lịch chỉ trong vài bước. Quản lý hồ sơ sức khỏe của thú cưng với mã QR.</p>
          <div className="hero-actions">
            <Link className="btn" to="/facilities">
              Tìm cơ sở
            </Link>
            <Link className="btn btn-light" to="/register">
              Đăng ký miễn phí
            </Link>
            <Link className="btn btn-light" to="/login">
              Đăng nhập
            </Link>
          </div>
        </div>
        <HeroArt />
      </section>
      <div className="features">
        {FEATURES.map((f) => (
          <article className="card feature" key={f.title}>
            <span className="feature-icon" aria-hidden="true">
              {f.icon}
            </span>
            <h2>{f.title}</h2>
            <p>{f.text}</p>
          </article>
        ))}
      </div>
    </>
  );
}

function OwnerHome({ name }: { name: string }) {
  const [pets, setPets] = useState<Pet[] | null>(null);
  const [upcoming, setUpcoming] = useState<BookingView[] | null>(null);

  useEffect(() => {
    get<Pet[]>('/pets').then(setPets).catch(() => setPets([]));
    get<{ upcoming: BookingView[] }>('/bookings/mine')
      .then((r) => setUpcoming(r.upcoming))
      .catch(() => setUpcoming([]));
  }, []);

  return (
    <>
      <PageTitle title={`Xin chào, ${name}`} />
      <div className="quick-actions">
        <Link className="tile" to="/facilities">
          <span aria-hidden="true">🔍</span> Tìm cơ sở và đặt lịch
        </Link>
        <Link className="tile" to="/pets/new">
          <span aria-hidden="true">➕</span> Thêm thú cưng
        </Link>
        <Link className="tile" to="/bookings">
          <span aria-hidden="true">📅</span> Lịch hẹn của tôi
        </Link>
      </div>

      <section className="card">
        <h2>Lịch hẹn sắp tới</h2>
        {upcoming === null ? (
          <Spinner />
        ) : upcoming.length === 0 ? (
          <p className="muted">
            Bạn chưa có lịch hẹn sắp tới. <Link to="/facilities">Tìm cơ sở để đặt lịch</Link>
          </p>
        ) : (
          <ul className="list">
            {upcoming.slice(0, 3).map((b) => (
              <li key={b.id}>
                <strong>{b.pet.name}</strong> – {b.service.name} tại {b.facility.name}
                <div className="muted">
                  {b.startTime} ngày {formatDate(b.date)} · {b.staff.name}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Thú cưng của tôi</h2>
        {pets === null ? (
          <Spinner />
        ) : pets.length === 0 ? (
          <p className="muted">
            Bạn chưa có hồ sơ thú cưng nào. <Link to="/pets/new">Tạo hồ sơ đầu tiên</Link>
          </p>
        ) : (
          <div className="pet-grid">
            {pets.map((p) => (
              <Link key={p.id} to={`/pets/${p.id}`} className="pet-card">
                <span className="pet-icon" aria-hidden="true">
                  {p.species === 'Mèo' ? '🐱' : p.species === 'Chó' ? '🐶' : '🐾'}
                </span>
                <strong>{p.name}</strong>
                <span className="muted">
                  {p.species}
                  {p.breed ? ` · ${p.breed}` : ''}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
