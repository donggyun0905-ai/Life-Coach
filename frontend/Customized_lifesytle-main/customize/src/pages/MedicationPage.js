import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { useSession } from '../context/SessionContext';
import { uploadPillImage } from '../api/pill';
import './MedicationPage.css';

function MedicationPage() {
  const navigate = useNavigate();
  const { selectedUser } = useSession();
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file) => {
    if (!file) return;

    const uid = selectedUser?.uid;
    if (!uid) {
      alert('UID가 없습니다.');
      return;
    }

    try {
      setUploading(true);
      const res = await uploadPillImage(uid, file);
      if (!res?.ok) {
        alert('사진에서 약 정보를 읽지 못했습니다. 밝은 곳에서 글자가 보이게 다시 찍어주세요.');
        return;
      }
      alert(`분석 완료: ${res.pill_name || '이름 미상'}\n(참고용 정보입니다. 복용 전 의사·약사와 상담하세요.)`);
      navigate('/medi-info');
    } catch (err) {
      console.error('업로드 실패:', err);
      const status = err?.response?.status;
      alert(status === 413 ? '사진 용량이 너무 큽니다.' : status === 400 ? '이미지 파일만 올릴 수 있습니다.' : '업로드 실패');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = ''; // 같은 파일 다시 선택 가능하게
    }
  };

  return (
    <div className="app-shell medication-container">
      <AppHeader />

      <button className="mediinfo" onClick={() => navigate('/medi-info')}>
        복용 약 정보 보기
      </button>

      <button className="takepill" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
        {uploading ? '업로드 중...' : '알약 찍기'}
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={(e) => handleUpload(e.target.files[0])}
      />
    </div>
  );
}

export default MedicationPage;
