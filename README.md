# 🚀 RoadMind – Self-Learning Road Damage Intelligence System

<p align="center">
  <strong>AI-Powered Road Damage Detection, Reporting & Infrastructure Intelligence Platform</strong>
</p>

<p align="center">
  <a href="https://roadmind-ai-zvmv.onrender.com">
    <img src="https://img.shields.io/badge/Live%20Demo-Visit%20RoadMind-2563EB?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Live Demo"/>
  </a>
  <img src="https://img.shields.io/badge/Platform-Web%20Application-0EA5E9?style=for-the-badge" alt="Platform"/>
  <img src="https://img.shields.io/badge/Focus-AI%20%26%20Road%20Safety-16A34A?style=for-the-badge" alt="Focus"/>
</p>

---

## 🌐 Live Application

**Experience RoadMind:** https://roadmind-ai-zvmv.onrender.com

RoadMind is an AI-powered road damage intelligence platform designed to make road infrastructure monitoring smarter, more accessible, and more efficient.

The platform combines artificial intelligence, GPS-based location services, interactive mapping, citizen participation, and road repair tracking to support better road maintenance workflows across India.

---

## 📌 Problem Statement

Road damage such as potholes, cracks, and deteriorating road surfaces creates safety risks for commuters and increases infrastructure maintenance challenges.

Traditional reporting and inspection processes can be time-consuming and lack centralized visibility.

RoadMind aims to address these challenges through a unified digital platform that enables citizens to report road damage, supports AI-assisted detection, and helps authorities manage inspections and repair activities.

## 💡 Our Solution

RoadMind provides an integrated workflow connecting citizens, road inspectors, and administrators.

- Citizens can report road damage with images and GPS coordinates.
- AI-assisted analysis identifies road damage and estimates severity.
- Inspectors can review and verify submitted reports.
- Administrators can manage users, inspection workflows, and repair tracking.
- Feedback and verified data can support future improvements to the detection system.

---

## ✨ Key Features

### 🤖 AI-Powered Road Damage Detection
- Image-based road damage analysis.
- Detection support for potholes, cracks, and surface damage.
- Damage severity classification.
- AI-generated analysis and detection information.
- Feedback-driven dataset improvement workflow.

### 📍 Smart GPS Location Detection
- Automatic device location detection.
- High-accuracy GPS readings where supported by the device.
- Manual location selection as an alternative.
- Location confirmation and interactive map selection.
- Storage of geographical coordinates and location information.

### 🗺️ Interactive India-Focused Map
- India-centered map experience.
- Road damage location visualization.
- Location search and map-based reporting.
- Geographical context for inspection and maintenance workflows.

### 👥 Role-Based Access Control

**Citizen**
- Register and securely log in.
- Submit road damage reports.
- Upload road images.
- Capture or manually select locations.
- Track report and repair progress.

**Inspector**
- Review submitted road damage reports.
- Verify or correct AI-assisted detections.
- Inspect reported locations.
- Provide feedback and update inspection information.

**Administrator**
- Manage users and access roles.
- Monitor road damage reports.
- Manage inspection and repair workflows.
- Review system analytics and AI-related information.

### 🔧 Road Repair Management
- Inspection verification.
- Repair status tracking.
- Before-and-after evidence management.
- Centralized reporting workflow.

### 🧠 Self-Learning Intelligence Workflow
- Collect verified inspection feedback.
- Organize road damage data.
- Support dataset management.
- Provide a foundation for future model evaluation and improvement.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React.js, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | SQLite |
| AI Integration | AI-powered image analysis |
| Authentication | JWT-based authentication |
| Maps & Location | GPS, Leaflet, OpenStreetMap-compatible mapping |
| Development Tools | Git, GitHub, VS Code |
| Deployment | Vercel, Render |
| Containerization | Docker |

*Technology and feature availability may vary across application modules and deployment configurations.*

---

## 🏗️ System Architecture

```text
                 ROAD MIND PLATFORM
                         |
          +--------------+--------------+
          |              |              |
       Citizen        Inspector       Admin
          |              |              |
          +--------------+--------------+
                         |
                  React Frontend
                         |
                   REST API Layer
                         |
                Node.js / Express
                         |
          +--------------+--------------+
          |              |              |
       Database       AI Analysis     GPS & Maps
        SQLite        Integration    Location
          |              |              |
          +--------------+--------------+
                         |
                Road Intelligence
                    Workflow
                         |
             Verification & Repair
                    Tracking
```

---

## 🔄 Application Workflow

1. **Report:** A citizen uploads an image of damaged road infrastructure.
2. **Locate:** The application captures GPS coordinates or accepts a manually selected location.
3. **Analyze:** The AI integration analyzes the submitted road image.
4. **Verify:** An inspector reviews and verifies the submitted information.
5. **Manage:** Administrators coordinate inspection and repair workflows.
6. **Track:** Citizens and authorized users can monitor report progress.
7. **Improve:** Verified feedback can contribute to future dataset and model improvements.

---

## 🔐 Security

- JWT-based user authentication.
- Role-based authorization.
- Password hashing.
- Protected administrative operations.
- Environment-based configuration for sensitive credentials.
- Server-side validation of API requests.

---

## 🚀 Deployment

RoadMind is deployed using:

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Source Code | GitHub |

**Live URL:** https://roadmind-ai-zvmv.onrender.com

Note: The current Render Free deployment uses ephemeral local storage. Database records and uploaded files stored locally may not persist across service restarts or redeployments.

---

## 📂 Project Structure

```text
roadmind-ai/
│
├── ai-engine/          # AI engine module
├── app/                # Application module
├── backend/            # Backend service module
├── server/             # Express API and server logic
├── src/                # Frontend source code
│   ├── pages/
│   ├── components/
│   └── ...
│
├── public/             # Static assets
├── data/               # Local application data
├── server.ts           # Server entry point
├── package.json        # Dependencies and scripts
├── vite.config.ts      # Vite configuration
├── tsconfig.json       # TypeScript configuration
├── docker-compose.yml  # Docker configuration
└── README.md
```

---

## 💻 Run Locally

### Prerequisites

- Node.js
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/JoshwaBaskar/roadmind-ai.git
```

### 2. Navigate to the project

```bash
cd roadmind-ai
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env` file in the project root and configure the required environment variables.

Example:

```env
NODE_ENV=development
JWT_SECRET=your_secure_random_secret
```

Add any additional AI provider credentials required by your configured AI integration. Never commit real secrets to GitHub.

### 5. Start the application

```bash
npm run dev
```

### 6. Build for production

```bash
npm run build
```

---

## 🎯 Project Objectives

- Improve accessibility of road damage reporting.
- Explore AI-assisted road damage identification.
- Make road damage locations easier to visualize.
- Support efficient inspection and repair coordination.
- Encourage citizen participation in infrastructure monitoring.
- Establish a foundation for continuously improving road damage intelligence.

---

## 🔮 Future Enhancements

- Dedicated mobile application.
- Advanced computer vision models for road damage detection.
- Real-time road condition monitoring.
- Integration with additional geospatial datasets.
- More comprehensive AI model evaluation and version management.
- Predictive road maintenance analytics.
- Integration with relevant public infrastructure systems.

---

## 👨‍💻 Developer

**Developed by Joshwa Baskar**

Final-year B.E. Computer Science and Engineering (AI & ML) student.

Interested in Artificial Intelligence, Machine Learning, Full-Stack Development, and building technology that solves real-world problems.

- GitHub: [JoshwaBaskar](https://github.com/JoshwaBaskar)
- Project Repository: [RoadMind AI](https://github.com/JoshwaBaskar/roadmind-ai)
- Live Application: [Launch RoadMind](https://roadmind-ai-zvmv.onrender.com)

---

## ⭐ Support

If you find this project interesting, consider giving the repository a ⭐ on GitHub.

**RoadMind – Building smarter roads through AI and technology.** 🛣️🤖
