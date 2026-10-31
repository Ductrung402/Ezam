import { deleteLessonPlan, exportLessonPlan, getLessonPlan, listLessonPlans, saveLessonPlan } from './lessonPlanService.js'
import { deleteSlideDeck, exportSlideDeck, getSlideDeck, listSlideDecks, saveSlideDeck } from './slideService.js'

export const lessonLibrary = { label: 'giáo án', tab: 'lessons', path: 'lesson-plans', idField: 'idGiaoAn', list: listLessonPlans, get: getLessonPlan, save: saveLessonPlan, delete: deleteLessonPlan, export: exportLessonPlan }
export const slideLibrary = { label: 'bộ slide', tab: 'slides', path: 'slides', idField: 'idSlide', list: listSlideDecks, get: getSlideDeck, save: saveSlideDeck, delete: deleteSlideDeck, export: exportSlideDeck }

export function getMaterialError(error) {
  if (typeof error.response?.data?.detail === 'string') return error.response.data.detail
  if (!error.isAxiosError && error.message) return error.message
  return 'Không thể thực hiện thao tác. Vui lòng thử lại.'
}
