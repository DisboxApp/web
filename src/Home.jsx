import { Button, Card } from 'react-bootstrap';
import './App.css';

import { BiLogIn } from 'react-icons/bi';
import { IoInfiniteSharp } from 'react-icons/io5';
import { MdLockOutline, MdMoneyOff, MdOutlineSpeed } from 'react-icons/md';
import { Link } from 'react-router';
import { SOURCE_CODE_URL } from './config.js';
import NavigationBar from './NavigationBar.jsx';

const cardStyle = { width: '18rem', height: '24rem' };

function Home() {
  return (
    <div style={{ height: "100%" }}>
      <NavigationBar />
      <main className="App App-header">
        <div style={{ width: "100%", backgroundColor: "#2F3136" }}>
          <h1 className="mt-3 display-title">
            <b>Disbox</b>
          </h1>
          <p className="display-subtitle h1">
            Free, fast, unlimited cloud storage.
          </p>
          <div className="m-5 home-actions">
            <Button as={Link} to="/setup" variant="primary"><b>Start using</b></Button>
            <Button as="a" className="m-2" variant="secondary" href={SOURCE_CODE_URL} target="_blank" rel="noopener noreferrer"><b>Find out more</b></Button>
          </div>
        </div>

        <div className="home-cards">
          <Card bg="dark" text="white" style={cardStyle} className="m-2 mt-5">
            <Card.Header><MdMoneyOff aria-hidden="true" /> Free</Card.Header>
            <Card.Body>
              <Card.Text style={{ fontSize: "1.1rem" }}>
                As free as it gets. No ads, no subscriptions, and no fees. All of our features are free to use, forever.
              </Card.Text>
            </Card.Body>
          </Card>
          <Card bg="dark" text="white" style={cardStyle} className="m-2 mt-5">
            <Card.Header><MdOutlineSpeed aria-hidden="true" /> Fast</Card.Header>
            <Card.Body>
              <Card.Text style={{ fontSize: "1.1rem" }}>
                Extremely high upload and download speeds and fast load times. Upload files of any size, and download them instantly.
              </Card.Text>
            </Card.Body>
          </Card>
          <Card bg="dark" text="white" style={cardStyle} className="m-2 mt-5">
            <Card.Header><IoInfiniteSharp aria-hidden="true" style={{ marginBottom: "0.4rem" }} /> Unlimited</Card.Header>
            <Card.Body>
              <Card.Text style={{ fontSize: "1.1rem" }}>
                No limits. Upload as many files as you want with no storage limit. Movies, music, images, backups, everything.
              </Card.Text>
            </Card.Body>
          </Card>
          <Card bg="dark" text="white" style={cardStyle} className="m-2 mt-5">
            <Card.Header><BiLogIn aria-hidden="true" style={{ marginRight: "0.4rem" }} />Simple</Card.Header>
            <Card.Body>
              <Card.Text style={{ fontSize: "1.1rem" }}>
                Just a discord account required. No email, no registration, no passwords, everything is tied to your Discord account.
                Just a few steps to get started.
              </Card.Text>
            </Card.Body>
          </Card>
          <Card bg="dark" text="white" style={cardStyle} className="m-2 mt-5">
            <Card.Header><MdLockOutline aria-hidden="true" /> Secure</Card.Header>
            <Card.Body>
              <Card.Text style={{ fontSize: "1.1rem" }}>
                All your files are stored on Discord's servers, and we have no access to them -
                we only store file metadata. Everything is open source and available on GitHub.
              </Card.Text>
            </Card.Body>
          </Card>
        </div>
      </main>
    </div>
  );
}

export default Home;
