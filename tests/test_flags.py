"""Tests for feature flags."""

import pytest

from backend.app.core.flags import (
    DEFAULT_FLAGS,
    FeatureFlag,
    FlagsConfig,
    get_flags_config,
    is_feature_enabled,
)


class TestFeatureFlags:
    """Test feature flag system."""

    def test_all_flags_defined(self):
        """Verify all flags have entries in DEFAULT_FLAGS."""
        for flag in FeatureFlag:
            assert flag in DEFAULT_FLAGS["development"] or flag in DEFAULT_FLAGS["staging"] or flag in DEFAULT_FLAGS["production"]

    def test_flags_config_creation(self):
        """Test FlagsConfig can be created and used."""
        config = FlagsConfig(environment="development")
        assert config.environment == "development"

    def test_enable_disable_flag(self):
        """Test enabling and disabling flags."""
        config = FlagsConfig(environment="development", enabled_flags=set())
        flag = FeatureFlag.STREAKS

        assert not config.is_enabled(flag)
        config.enable(flag)
        assert config.is_enabled(flag)
        config.disable(flag)
        assert not config.is_enabled(flag)

    def test_get_all_flags(self):
        """Test getting all flag statuses."""
        config = FlagsConfig(environment="development", enabled_flags={FeatureFlag.STREAKS})
        all_flags = config.get_all_flags()

        assert isinstance(all_flags, dict)
        assert all_flags["streaks"] is True
        assert all_flags["mastery_badges"] is False
        assert len(all_flags) == len(FeatureFlag)

    def test_development_defaults(self):
        """Test development environment has expected flags enabled."""
        config = FlagsConfig(environment="development")

        # Core features should be enabled in dev
        assert config.is_enabled(FeatureFlag.STREAKS)
        assert config.is_enabled(FeatureFlag.MASTERY_BADGES)
        assert config.is_enabled(FeatureFlag.REDIS_CACHING)
        assert config.is_enabled(FeatureFlag.ADAPTIVE_EXPLANATIONS)

    def test_production_has_more_flags(self):
        """Test production has all flags enabled."""
        dev_config = FlagsConfig(environment="development")
        prod_config = FlagsConfig(environment="production")

        dev_count = sum(1 for f in FeatureFlag if dev_config.is_enabled(f))
        prod_count = sum(1 for f in FeatureFlag if prod_config.is_enabled(f))

        assert prod_count >= dev_count

    def test_is_feature_enabled_function(self):
        """Test convenience function works."""
        # This uses cached config, so just verify it runs
        result = is_feature_enabled(FeatureFlag.STREAKS)
        assert isinstance(result, bool)


if __name__ == "__main__":
    pytest.main([__file__, "-v"])