import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import PublicRoute from './components/PublicRoute.jsx'
import TeacherLayout from './layouts/TeacherLayout.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import ChangePasswordPage from './pages/ChangePasswordPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import ExamsPage from './pages/ExamsPage.jsx'
import ExamDetailPage from './pages/ExamDetailPage.jsx'
import ExamEditPage from './pages/ExamEditPage.jsx'
import RoomCreatePage from './pages/RoomCreatePage.jsx'
import TeacherWaitingRoom from './pages/TeacherWaitingRoom.jsx'
import StudentLayout from './layouts/StudentLayout.jsx'
import StudentJoin from './pages/StudentJoin.jsx'
import StudentWaiting from './pages/StudentWaiting.jsx'
import StudentTaking from './pages/StudentTaking.jsx'
import StudentResult from './pages/StudentResult.jsx'
import MaterialsPage from './pages/MaterialsPage.jsx'
import MaterialDetailPage from './pages/MaterialDetailPage.jsx'
import RoomHistoryPage from './pages/RoomHistoryPage.jsx'
import RoomStatisticsPage from './pages/RoomStatisticsPage.jsx'
import TeacherCreatePage from './pages/TeacherCreatePage.jsx'
import ClassroomsPage from './pages/ClassroomsPage.jsx'
import CommunityPage from './pages/CommunityPage.jsx'
import StudentAuthPage from './pages/StudentAuthPage.jsx'
import StudentDashboardPage from './pages/StudentDashboardPage.jsx'
import StudentPracticePage from './pages/StudentPracticePage.jsx'

export default function App() {
  const { search, pathname } = useLocation()
  return (
    <Routes>
      <Route element={<StudentLayout />}>
        <Route path="/" element={<StudentJoin />} />
        <Route path="/join" element={<StudentJoin />} />
        <Route path="/exam-room/:code/waiting" element={<StudentWaiting />} />
        <Route path="/exam-room/:code/taking" element={<StudentTaking />} />
        <Route path="/exam-room/:code/result" element={<StudentResult />} />
        <Route path="/practice/:code" element={<StudentPracticePage />} />
        <Route path="/student/login" element={<StudentAuthPage mode="login" />} />
        <Route path="/student/register" element={<StudentAuthPage mode="register" />} />
        <Route path="/student/dashboard" element={<StudentDashboardPage />} />
      </Route>
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<TeacherLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="/create" element={<TeacherCreatePage key={search} />} />
          <Route path="/materials" element={<MaterialsPage />} />
          <Route path="/materials/lesson-plans/:id" element={<MaterialDetailPage key={pathname} />} />
          <Route path="/materials/slides/:id" element={<MaterialDetailPage key={pathname} isSlide />} />
          <Route path="/classrooms" element={<ClassroomsPage />} />
          <Route path="/community" element={<CommunityPage />} />
          <Route path="/exams" element={<ExamsPage />} />
          <Route path="/exams/create-ai" element={<Navigate to="/create?type=exam" replace />} />
          <Route path="/exams/:examId" element={<ExamDetailPage />} />
          <Route path="/exams/:examId/edit" element={<ExamEditPage />} />
          <Route path="/rooms/create" element={<RoomCreatePage />} />
          <Route path="/rooms/history" element={<RoomHistoryPage />} />
          <Route path="/rooms/:id/statistics" element={<RoomStatisticsPage />} />
          <Route path="/rooms/:id/waiting" element={<TeacherWaitingRoom />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
