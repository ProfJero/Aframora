import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';

function Prose({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-3xl space-y-4 px-4 py-10 leading-relaxed text-stone-700">{children}</div>;
}

function H1({ children }: { children: React.ReactNode }) {
  return <h1 className="text-3xl font-bold tracking-tight text-stone-900">{children}</h1>;
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="pt-4 text-xl font-semibold text-stone-900">{children}</h2>;
}

export function Advertise() {
  const { session, profile } = useAuth();
  const cta =
    session && (profile?.role === 'provider' || profile?.role === 'admin') ? (
      <Link to="/provider" className="btn btn-primary">Go to my listings</Link>
    ) : (
      <Link to="/signup?role=provider" className="btn btn-primary">Create a free provider account</Link>
    );
  return (
    <Prose>
      <H1>List your hostel or rooms on Aframora — free</H1>
      <p>
        Reach UCC students looking for accommodation in Amamoma, Kwaprow, Apewosika, Ayensu, Kokoado, Duakor and
        around campus. Basic listings are free at launch: no listing fee, no subscription, no commission.
      </p>
      <ol className="list-decimal space-y-2 pl-6">
        <li>Create an account and add your contact details (phone and WhatsApp).</li>
        <li>Add your listing: each room option with its own price and payment period, photos and facilities.</li>
        <li>Submit for review. Our team checks it, usually within a day.</li>
        <li>Students contact you directly on WhatsApp or by phone.</li>
        <li>Tap "Still available" at least every 14 days so your listing stays at the top and stays visible.</li>
      </ol>
      <H2>Listing standards</H2>
      <ul className="list-disc space-y-1 pl-6">
        <li>Show the full price per person and the period it covers (month, semester, academic year).</li>
        <li>State compulsory extra charges (utilities, service, maintenance, agent fees). Hidden costs lead to removal.</li>
        <li>Use real, recent photos of the actual rooms that you have permission to use.</li>
        <li>Agents must say they are agents and should give their Real Estate Agency Council licence number.</li>
        <li>Respect current Rent Control directives on hostel fees and advance payments.</li>
      </ul>
      <div className="pt-2">{cta}</div>
    </Prose>
  );
}

export function Safety() {
  return (
    <Prose>
      <H1>Safety & how Aframora works</H1>
      <H2>What our checks mean</H2>
      <ul className="list-disc space-y-1 pl-6">
        <li><strong>Reviewed:</strong> every listing is read by our team before it appears. This is a content check, not proof of ownership or a guarantee of quality.</li>
        <li><strong>Confirmed N days ago:</strong> when the provider last told us the place is still available. Listings that are not reconfirmed are flagged, then hidden.</li>
        <li><strong>Phone verified:</strong> our team has confirmed the provider's phone number.</li>
        <li><strong>Agent:</strong> the person listing is an agent, not the owner or manager. Ask whether any agent fee applies.</li>
      </ul>
      <H2>Before you pay anyone</H2>
      <ul className="list-disc space-y-1 pl-6">
        <li>Aframora never collects rent, deposits, booking or "protocol" fees, and will never ask you to pay us.</li>
        <li>Visit the room in person, ideally with a friend, before paying.</li>
        <li>Confirm who owns or manages the property and pay to a named hostel account where possible.</li>
        <li>Get a written receipt stating the room, the amount and the period covered.</li>
        <li>Be wary of prices far below others in the same area, or pressure to pay immediately.</li>
      </ul>
      <H2>Your rights (Ghana)</H2>
      <p>
        Hostel fees and advance payments are regulated by the Rent Control Department. In May 2026 Rent Control
        announced a freeze on hostel fee increases for the 2026/27 academic year, and it has applied the Rent Act's
        limit on advance rent to hostels; some operators dispute this. If you are asked to pay an increase or a long
        advance, check with the UCC SRC or Rent Control before paying.
      </p>
      <p className="text-sm text-stone-500">This is general information, not legal advice.</p>
      <H2>Something wrong?</H2>
      <p>Use “Report this listing” on any listing page. Reports are reviewed by our team.</p>
    </Prose>
  );
}

export function Terms() {
  return (
    <Prose>
      <H1>Terms & privacy (pilot)</H1>
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Draft for the pilot. Final terms and privacy notice will be reviewed by a qualified Ghanaian professional before
        public launch.
      </p>
      <H2>The service</H2>
      <p>
        Aframora is a listing and discovery platform. We do not own, manage, rent out or inspect properties, and we are
        not a party to any agreement between students and providers. We never collect payments.
      </p>
      <H2>Providers</H2>
      <p>
        Providers are responsible for the accuracy of their listings, prices, charges and photos. We may reject,
        suspend or remove listings or accounts that are misleading, out of date or break our listing standards.
      </p>
      <H2>Your data</H2>
      <p>
        We store account details (name, email), provider contact details shown on listings, and reports you send. Report
        senders' IP addresses are stored only as a one-way hash for spam prevention. Contact-button clicks are counted
        without recording who clicked. We do not sell personal data. To access or delete your data, contact the
        Aframora team.
      </p>
    </Prose>
  );
}

export function NotFound() {
  return (
    <Prose>
      <H1>Page not found</H1>
      <Link to="/" className="btn btn-primary">Back to search</Link>
    </Prose>
  );
}
