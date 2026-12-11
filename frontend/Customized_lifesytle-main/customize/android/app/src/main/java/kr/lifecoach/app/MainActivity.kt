package kr.lifecoach.app

import android.os.Bundle
import com.getcapacitor.BridgeActivity

// 웹 앱(React)을 띄우는 Capacitor 액티비티 + 건강 데이터 동기화 플러그인 등록
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(LifeCoachPlugin::class.java)
        super.onCreate(savedInstanceState)
        HealthSync.schedulePeriodic(this)
    }
}
