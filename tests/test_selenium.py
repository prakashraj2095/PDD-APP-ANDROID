import os
import unittest
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


BASE_URL = os.environ.get("APP_URL", "http://localhost:8080")


class FocusForgeE2ETest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        options = Options()
        options.add_argument("--headless=new")
        options.add_argument("--no-sandbox")
        options.add_argument("--disable-dev-shm-usage")
        options.add_argument("--window-size=1440,900")
        cls.driver = webdriver.Chrome(options=options)
        cls.wait = WebDriverWait(cls.driver, 10)

    @classmethod
    def tearDownClass(cls):
        cls.driver.quit()

    def test_01_splash_screen_and_logo(self):
        self.driver.get(BASE_URL)
        title_el = self.wait.until(
            EC.visibility_of_element_located((By.CLASS_NAME, "splash-title"))
        )
        self.assertEqual(title_el.text.strip(), "FocusForge")

        logo = self.driver.find_element(By.CSS_SELECTOR, "#splash-screen .app-logo-img")
        self.assertTrue(logo.is_displayed())

    def test_02_navigate_to_auth_views(self):
        self.driver.get(BASE_URL)
        btn = self.wait.until(
            EC.element_to_be_clickable((By.ID, "btn-continue-signin"))
        )
        btn.click()

        login_view = self.wait.until(
            EC.visibility_of_element_located((By.ID, "login-view"))
        )
        self.assertTrue(login_view.is_displayed())

        # Switch to Sign Up tab
        signup_tab = self.driver.find_element(By.CSS_SELECTOR, '.auth-tab[data-target="signup-view"]')
        signup_tab.click()
        signup_view = self.wait.until(
            EC.visibility_of_element_located((By.ID, "signup-view"))
        )
        self.assertTrue(signup_view.is_displayed())

        # Switch back to Log In and open Forgot Password
        login_tab = self.driver.find_element(By.CSS_SELECTOR, '#signup-view .auth-tab[data-target="login-view"]')
        login_tab.click()
        forgot_btn = self.wait.until(EC.element_to_be_clickable((By.ID, "btn-forgot-password")))
        forgot_btn.click()
        forgot_view = self.wait.until(
            EC.visibility_of_element_located((By.ID, "forgot-view"))
        )
        self.assertTrue(forgot_view.is_displayed())


if __name__ == "__main__":
    unittest.main(verbosity=2)
